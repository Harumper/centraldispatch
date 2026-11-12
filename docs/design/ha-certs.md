# Design — HA du Master & gestion centralisée des certificats

Statut : **cible validée**, à exécuter par étapes. Ce document fige l'architecture décidée ;
chaque lot s'y réfère.

> **Note de retrait — 3 novembre 2026 (retrait de l'agent, lots 1 à 5).** L'**agent de certificats** `cd-agent` et la
> **HA multi-hôte** (hôtes de secours, étape 5) décrits ci-dessous ont été **retirés** : plus de dépôt de certificat sur
> un backend, plus de port mTLS 4245, plus de canal ni de miroir, plus de releases signées ni de code Go. La terminaison
> « Backend » (passthrough) est retirée elle aussi (lots A à C, 4 novembre 2026) : CentralDispatch termine le TLS public
> au Master ou au Dispatcher, point. La **HA sur une machine** (répliques derrière l'edge HAProxy) reste inchangée. Le hook `certAgentHooks()` du
> socle reste défini et inerte. Les tables `agent_deployments`, `agent_registrations`, `agent_pki` et `ha_standby_hosts`
> sont supprimées (migration `20261115000000`, lot 6) ; `CertConsumer` et `CertConsumerDomain` le sont ensuite (migration
> `20261118000000`, 7 novembre 2026) — les colonnes `consumerId` des tables du socle (libres, sans FK) restent. Ces
> passages sont conservés comme **historique de conception**.

> **Note de retrait — 2 novembre 2026 (lots R1 à R7).** Le **brokeur DNS-01** décrit ci-dessous a été **retiré** :
> CentralDispatch émet lui-même les certificats (garde centralisée, moteur `cd-certs`), et un Dispatcher émet ses
> certificats par hôte en HTTP-01. La garde d'un domaine terminé au Dispatcher est **déduite** du mode de certificat
> (DNS_WILDCARD → CENTRAL, HTTP_PER_HOST → ISOLATED). La valeur ISOLATED reste dans l'enum (valeur neutre d'un domaine
> terminé au Master). Disparaissent aussi les identités `dispatcher:*`, les clients DNS-01 et le port VPN 4244. La
> révocation d'un hôte de secours se fait dans Système › HA. Les passages sur le brokeur sont conservés comme
> **historique de conception**.

## 1. But

Rendre le **Master** (edge Traefik) hautement disponible, en commençant par le cas simple
**deux conteneurs sur une même machine**. Le vrai gain à ce stade : **mise à jour / recréation
du Master sans coupure** (cause de coupure la plus fréquente aujourd'hui) + résilience au crash
d'un conteneur. La panne hôte viendra avec le multi-machine.

Le verrou, c'est l'**état ACME** : Traefik OSS ne sait pas partager `acme.json` entre instances.
→ On **sort l'émission des certs du Master** pour le rendre **sans état**, donc réplicable.

## 2. Décisions verrouillées

- **EXP-02 → option (b)** : CD émet les certs, les Masters deviennent sans état.
- **Modèle d'émission** (validé par Tailscale / Pangolin) : **CD = brokeur DNS-01**, le
  **consommateur génère sa propre clé** quand il peut → la clé ne transite pas. CD ne détient
  de clé que dans le mode centralisé.
- **Deux modes de stockage de clé** (réglables par consommateur) :
  - **Isolé (défaut)** : clé générée et gardée par le consommateur ; CD ne stocke que le
    **cert public + métadonnées** (expiry).
  - **Centralisé (option)** : CD détient la clé **chiffrée en BDD** (AES-256-GCM / `ENCRYPTION_KEY`).
- **Trois crans de terminaison TLS** (choix d'archi, du moins au plus profond) :
  Master / Dispatcher / Backend.

Prior art : Tailscale (control-plane brokerise DNS-01, clé sur le nœud), Pangolin (serveur de
certs dédié, DNS-01, certs chiffrés en Postgres + fichiers), cert-manager/Vault PKI, certdeploy
(distribution de certs aux backends), step-ca.

## 3. Composants cible

- **Émetteur / brokeur CD** (le code EXP-02 B2 existe, à généraliser) : émet en DNS-01
  (zone hub, délégation CNAME, émission directe) ; expose un **brokeur** `present`/`cleanup`
  (contrat compatible `httpreq` de lego) pour que des consommateurs fassent leur propre ACME.
- **Store de certs en BDD** : `IssuedCertificate` (noms, `notAfter`, empreinte, `certPem`,
  `keyEnc?` rempli en mode centralisé seulement, consumerId). Les certs chiffrés partent dans la
  **sauvegarde BDD habituelle** → la dette « acme.json non sauvegardé » se referme.
- **Matérialisation fichier** : en centralisé, CD écrit `cert`/`key` dans **`/certs` sur l'hôte
  du Master** (mode 600), **restreint au Master** (correctif C4 : aujourd'hui `/certs` est monté
  sur toutes les instances). Traefik sert des fichiers (`tls.certificates`), **plus de
  `certResolver`**.
- **Router ACME :80 sur le Master** (clair, sans état) : `PathPrefix(/.well-known/acme-challenge/)`
  → **renvoie vers CD** (ou vers le bon Dispatcher au cran Dispatcher). Le `:80` du Master reste
  le point d'entrée unique des challenges HTTP-01.
- **Frontal L4 (`cd-edge`, HAProxy)** [cran HA] : tient les `:80/:443` de l'hôte, passthrough
  TCP + PROXY protocol vers les Masters, health-check `/ping`, actif/secours.
- **Agent backend** [cran backend, plus tard] : façon certdeploy, pull du cert + reload service,
  sur le VPN (distant) ou mTLS LAN (local).

## 4. Mécaniques clés

- **DNS-01** : pose d'un TXT `_acme-challenge` via l'API OVH. **Aucun port 80**, indépendant de
  qui reçoit le trafic → émissible depuis n'importe où, clé jamais transmise. Couvre tes domaines
  et les domaines étrangers **avec CNAME de délégation**.
- **HTTP-01** : challenge sur `:80`, qui arrive **toujours au Master**. Le Master ne le résout
  pas ; il **route** `/.well-known/acme-challenge/` vers le client ACME (CD, ou le Dispatcher).
  Nécessaire pour un domaine étranger **sans** délégation.
- **Règle simple** : domaine à toi → DNS-01 → isolation gratuite ; domaine étranger sans
  délégation → HTTP-01 → la clé naît là où arrive le `:80` puis est distribuée (elle transite).
  Le **CNAME de délégation** ramène tout en DNS-01 — réflexe par défaut.

## 5. Cas d'usage de base

Couverts par le socle + jalon HA (**TLS au Master, centralisé**) :
1. Ton domaine OVH, service local → DNS-01.
2. Domaine étranger avec CNAME délégué → DNS-01 via délégation.
3. Domaine étranger sans délégation → HTTP-01 (Master route vers CD).
4. Backend distant (VPN) → identique au cas 1 (le VPN ne sert qu'à joindre le backend).

Crans ultérieurs (TLS plus profond) :
5. **TLS au Dispatcher** : DNS-01 (brokeur `httpreq`) ou HTTP-01 (lui-même) ; Master en
   passthrough `:443`, L7 `:80`. Isolé ou centralisé.
6. **TLS au backend** : cert émis par CD (DNS-01) et poussé via l'agent (clé transite, centralisé —
   seul mode d'un agent depuis le retrait de l'isolé, voir « Retrait du mode isolé des agents »).
   Reload service. Bout en bout.

## 6. Feuille de route

1. **Socle (serveur, sans exposition)** — généraliser l'émetteur B2 : multi-noms / multi-zones
   (hub, délégation, directe), `IssuedCertificate` + clé chiffrée, **renouvellement planifié**,
   **écriture TXT Cloudflare** (manquante aujourd'hui), **HTTP-01 servi par CD**. **Ne change
   rien au Master.** Banc staging.
2. **Master sans état (clôt EXP-02 b)** — import de `acme.json` **sans réémission**, dépôt dans
   `/certs`, `tls.yml` + routers en `tls: {}`, **retrait des resolvers / identifiants / volume
   `letsencrypt`**, `/certs` restreint au Master. **Bascule à froid, avec rollback.**
3. **HA une machine** — frontal L4 + réplique + mises à jour rolling. Le réplique lit les mêmes
   `/certs` : pas de cas « consommateur ».
4. **Brokeur exposé + crans** — `CertConsumer` (jeton + périmètre), cran Dispatcher (`httpreq`),
   relais brokeur VPN, agent backend (centralisé seulement).
5. **Multi-machine** — VIP keepalived ou bascule DNS, distribution de config distante, overlay.

## 7. Prérequis & discipline

- **Snapshot** de la machine **avant la bascule (étape 2)** — remplace tout lot de « sauvegarde
  acme.json ». En dev, `acme.json` est vide : rien à sauvegarder.
- **Import sans réémission** à l'étape 2 — sinon risque de **quota Let's Encrypt**.
- **Prouver la délégation CNAME** (attendre un renouvellement naturel) **avant** toute rotation
  de la clé OVH.
- **`/certs` restreint au Master** (C4) dès que des clés y sont déposées.
- **`ENCRYPTION_KEY`** protège désormais aussi les clés de certs (mode centralisé) → sa
  sauvegarde et sa rotation deviennent un vrai sujet.

## 8. Open-core

La **HA/clustering** est **Pro / `ee`** (tranché : `backend/src/ee/masterHa/`, Pangolin la met
aussi en Enterprise). Le socle d'émission reste **cœur** (c'est l'infra de base) ; le
cloisonnement multi-tenant du brokeur relève de `ee/delegation`.

## 9. Avancement

- **Étape 1 (socle)** — implémentée dans `backend/src/services/certSocle/` (émetteur multi-noms /
  multi-zones, TXT OVH + Cloudflare, `IssuedCertificate`, renouvellement quotidien, HTTP-01 servi
  par CD sur `/.well-known/acme-challenge/<token>`). Interrupteurs : `EXP02_WILDCARD_ISSUER=1`
  (le socle tourne ; off par défaut) et `CERTS_ACME_DIRECTORY` (`staging` par défaut,
  `production` seulement sur ce littéral, ou l'URL d'une autre AC). Le Master n'est pas touché.
- Pièges relevés au banc (corrigés) : le serveur ACME **réutilise** les autorisations encore
  valides (aucun défi à répondre) ; le certificat se télécharge depuis l'ordre **finalisé**.
- **Étape 2 (Master sans état)** — code livré, **bascule prod non faite** (gatée). Interrupteur
  `AppSettings.masterTlsSource` : `TRAEFIK_ACME` (défaut, comportement historique) ou `CD_FILES`,
  posé **uniquement** par la commande `certsMaster` (jamais par un déploiement). En `CD_FILES` :
  plus de resolver ni d'identifiant DNS sur le Master, plus de volume `letsencrypt` ; `tls.yml`
  (fichiers `/certs/cd/<nom>-<empreinte>.crt|key` + certificat par défaut du store) ; routers en
  `tls: {}` ; router `:80` `/.well-known/acme-challenge/` (priorité 2 000 000) → CD via le réseau
  `cd-acme-<master>` (alias `cd-api`). `/certs` monté sur le Master seul (C4, dans tous les modes).
  Piège : tant que le Master n'est pas **recréé**, sa config statique garde les resolvers et le
  gestionnaire HTTP-01 **interne** de Traefik intercepte le chemin ACME → le HTTP-01 piloté par CD
  n'aboutit qu'après la recréation (le service par fichiers, lui, est pris à chaud).

- **Étape 3 (HA une machine)** — code livré, éprouvé en dev, **aucune bascule prod**. Module **Pro**
  `backend/src/ee/masterHa/` (licence commerciale, décision open-core (b)) : le cœur ne l'appelle que
  par les crochets `masterHaHooks()` d'`eeRegistry` ; édition cœur = Master unique, inchangé.
  Réglages `masterReplicas` (1 = pas de HA) et `masterEdgeSubnet` (colonnes du cœur, inertes sans
  le module), posés **uniquement** par la commande `masterHaCli` ; HA active seulement
  avec `masterTlsSource = CD_FILES`. Topologie : `‹master›` (réplica 1, garde son nom) +
  `‹master›-r2…rN` (clones du Master sans ports hôte, mêmes montages → une seule config dynamique et
  un seul `/certs`, rechargés par tous) ; `‹master›-edge` (HAProxy épinglé) seul détenteur des ports
  publics, passthrough TCP, PROXY v2, santé `/ping`, round-robin, `retries` + `redispatch`.
  PROXY protocol des Masters : confiance au **seul sous-réseau `cd-edge-‹master›`** (un en-tête forgé
  depuis un autre réseau est ignoré). Rolling (recréation / mise à jour du Master) : drain →
  maintenance → recréation → le **nouveau** conteneur répond à `/ping` → nouvelle IP poussée → prêt,
  un réplica à la fois. Mesuré en dev : rolling et crash d'un réplica **0 échec** ; `enable` /
  `disable` = une coupure unique d'environ 2-3 s (bascule des ports hôte). Ne protège **pas** la
  panne hôte (l'hôte et `cd-edge` restent des points uniques — étape 5). Piège : un `docker kill`
  est un arrêt manuel pour Docker (`unless-stopped` ne relance pas) ; un réplica arrêté n'est
  recréé qu'au prochain déploiement / démarrage de l'API.

- **Étape 4a (brokeur exposé)** — code livré, éprouvé en dev contre Pebble. Module **Pro**
  `backend/src/ee/delegation/certBroker/` (jeton, périmètre, relais = cloisonnement multi-tenant).
  `CertConsumer` (nom, empreinte sha256 du secret, garde `ISOLATED` par défaut / `CENTRAL`,
  révocation) + `CertConsumerDomain` (périmètre = domaines CD **et leurs sous-domaines**) ; migration
  Pro inerte `20261022000000_cert_broker_consumers` (`AcmeChallengeRecord.consumerId` nullable).
  Admin : `GET/POST /api/delegation/cert-consumers`, `PUT /:id/domains`, `POST /:id/rotate|revoke`
  (secret montré **une seule fois**). Brokeur public (Basic, identifiant = id du consommateur) :
  `POST /api/delegation/cert-broker/present|cleanup` (format lego `httpreq` en mode `RAW` :
  `{domain, token, keyAuth}` ; TXT = base64url(sha256(keyAuth))) et `/certificate` (dépôt du
  certificat **public** du mode isolé ; toute clé privée est refusée). Codes : 401 uniforme
  (inconnu / révoqué / mauvais secret), **403 hors périmètre (aucun TXT écrit)**, 429 par
  consommateur, 502 côté DNS. Purge des défis orphelins (> 1 h) toutes les 15 min.
  Côté consommateur : `lego --dns httpreq` avec `HTTPREQ_ENDPOINT=https://<cd>/api/delegation/cert-broker`,
  `HTTPREQ_MODE=RAW`, `HTTPREQ_USERNAME=<id>`, `HTTPREQ_PASSWORD=<secret>`.
  **Relais VPN** : une machine enrôlée (groupe `offlan`) joint le brokeur sur `‹ip relais›:4244`
  (règle Nebula entrante TCP 4244, sources limitées à la plage machines) → socket unix
  `/run/vpn-enroll/broker.sock` de l'API. Banc : lego réel → certificat Pebble émis par le
  brokeur (y compris par le relais), demande hors périmètre refusée 403, clé privée absente de la
  base, des journaux et des fichiers ; mode centralisé : clé chiffrée en base, déchiffrable.

- **Étape 4b (cran Dispatcher)** — code livré, éprouvé en dev contre Pebble, **frontière open-core
  à trancher** (proposition : cran cœur `services/traefik/dispatcherTls/`, identité brokeur ee
  `ee/delegation/certBroker/dispatcherIdentity.ts` via le crochet `certBrokerHooks()`). Par domaine,
  `Domain.tlsTermination` `MASTER` (défaut, inchangé) | `DISPATCHER`, et `dispatcherCustody`
  `ISOLATED` (défaut) | `CENTRAL` (migration cœur `20261023000000_dispatcher_tls_termination`).
  Seulement pour un Dispatcher **derrière un Master, sans WAF** (un passthrough contournerait le
  WAF), domaine avec certificat ; ailleurs le champ est inerte. Réglage : onglet Certificat du domaine.
  - **Master** : routeur TCP `HostSNI(nom) || HostSNIRegexp(*.nom)` en `tls.passthrough` sur ses
    entrypoints HTTPS → `‹dispatcher›:443` enveloppé en **PROXY v2** (serversTransport `cd-proxy-v2`).
    Traefik évalue les routeurs TCP par SNI avant les routeurs HTTP : les autres domaines restent
    terminés par le Master (isolation SNI) ; un autre domaine déclaré SOUS le domaine passthrough
    (`shop.x` à côté de `x`) en est retranché (`&& !(HostSNI(shop.x) || HostSNIRegexp(*.shop.x))`,
    idem sur `:80`) et garde sa propre terminaison. `:80` du domaine remis tel quel au Dispatcher
    (`dispatch-‹slug›-http`, priorité au-dessus du routeur ACME du mode fichiers). Aucun certificat
    ni aucune clé du domaine sur le Master ; son montage est désormais **`/certs/cd` seul**.
  - **Dispatcher** : entrypoint `websecure :443` avec PROXY protocol (plages privées ; aucun port
    hôte), L7 déplacé ici (lan-only sur l'IP client réelle, forceHttps hors chemin ACME, www/apex,
    `cd-errors` + catch-all HTTPS). Isolé : la clé naît sur le Dispatcher — résolveur `cd-broker`
    (DNS-01 via le brokeur, lego `httpreq`, identité machine `dispatcher:‹nom›` créée au premier
    build, secret chiffré, périmètre = ses domaines brokeur, réseau `cd-acme-‹dispatcher›` alias
    `cd-api`) quand le module Pro est actif, sinon `letsencrypt-http` (HTTP-01 sur son `:80`).
    Centralisé : CD émet (socle) et matérialise **dans le seul répertoire du Dispatcher**
    (`‹certs›/dispatchers/‹nom›` → `/certs`), uniquement les certificats dont **tous** les noms sont
    à lui ; jamais sur le Master. Annuaire ACME = celui du socle (`CERTS_ACME_DIRECTORY`, staging
    par défaut). Bancs : `CERTS_ACME_CA_FILE`, `CERTS_ACME_DNS_RESOLVERS`, `CERTS_ACME_DNS_SKIP_ANS`.
  - **Renouvellement** : isolé = Traefik du Dispatcher (natif) ; centralisé = `renewDue` du socle,
    puis régénération du Dispatcher (nouvelle empreinte → rechargement à chaud). Le planificateur ne
    planifie **jamais** un domaine isolé terminé au Dispatcher et planifie les centralisés même hors
    mode fichiers.
  - **Pièges** : HTTP-01 au Dispatcher impossible tant que le Master a son propre résolveur HTTP-01
    (son routeur ACME interne répond en premier) — la validation l'annonce ; utiliser le brokeur, le
    centralisé ou un Master en mode fichiers. Passer un domaine en `DISPATCHER` ouvre le `:443` et
    les résolveurs du Dispatcher (config statique) : depuis le lot C2, la **bascule** (`handover.ts`) le
    recrée elle-même si sa config statique a dérivé, attend son certificat, puis bascule — plus aucune
    recréation à la main. Rotation d'une identité Dispatcher : effective à sa recréation.
  - Banc (dev, Pebble) : brokeur DNS-01 (wildcard émis sur le Dispatcher, clé absente de la base,
    des journaux et des fichiers de CD, contrôle = 1), HTTP-01 (Master en mode fichiers), centralisé
    (certificat servi = fichier matérialisé, rien côté Master) ; renouvellements sur expiration
    proche : centralisé (socle, rechargement à chaud) et isolé (Traefik du Dispatcher, brokeur et
    HTTP-01 — certificats Pebble à 10 jours) ; isolation SNI y compris un domaine Master imbriqué
    sous le domaine passthrough ; lan-only évalué sur l'IP client réelle (plage client → 200, plage
    Master↔Dispatcher → 403) ; forceHttps, www/apex, catch-all et marquage 5xx (`/__cd_error/500`)
    au Dispatcher.

- **Étape 4c (cran backend + agent) — lots 6a et 6b livrés, éprouvés en dev contre Pebble.** Tout en **ee** :
  `backend/src/ee/agent/` (flag `AGENT_ENABLED`, admin `/api/agent`) et l'agent Go `ee/agent/`
  (`cd-agent`, dépendance : `coder/websocket` ; job CI `agent-go`).
  - **Canal** : port mTLS dédié `AGENT_PORT` (4245), **hors VPN et hors nginx** (le contrôle et les
    certificats passent VPN coupé). CA X.509 privée des agents dans CD (`agent_pki`, clé chiffrée
    `ENCRYPTION_KEY`) : certificat serveur (SAN = `AGENT_SERVER_NAMES`) et certificats clients.
    WebSocket sortant `/ws` accepté **seulement** pour un certificat signé par la CA dont l'empreinte
    est celle d'un agent actif ; ping 30 s, reconnexion à backoff exponentiel + jitter.
  - **Enregistrement** (modèle throwaway du VPN) : `POST /api/agent/backends/:id/registration` → commande
    `cd-agent register --url … --ca <CA épinglée> --token <nonce>` (nonce haché, usage unique, 15 min,
    le suivant remplace le précédent, refus uniforme). L'agent génère sa clé et sa CSR **sur le
    backend** ; CD signe (identité = CN + URI SAN = id du consommateur). L'agent se rattache au
    `Backend` existant (LAN ou VPN) : identité = `CertConsumer` étendu (`backendId`, empreinte,
    version, hôte), son périmètre, sa révocation (canal coupé, 401 ensuite).
  - **Installation / reload** (`agent_deployments`) : chemins absolus que l'agent n'accepte que sous
    `--install-root` (local) ; paire vérifiée avant toute écriture ; échange atomique (temp + fsync +
    rename) ; reload par **stratégie sans shell** (`DOCKER_SIGNAL|DOCKER_RESTART` via l'API Docker,
    `SYSTEMD_RELOAD|SYSTEMD_RESTART`, `COMMAND` seulement si l'agent est lancé avec
    `--allow-command-reload`, `NONE`) — lot C3 : la **cible** aussi est consentie localement
    (`--allow-container`, `--allow-unit` ; rien par défaut ; jamais un `*.target`) ; `checkAddress` optionnelle = le service doit présenter le
    nouveau certificat. Reload en échec ou contrôle négatif → anciens fichiers remis + reload dessus.
  - Banc (dev, Pebble, nginx) : enregistrement (jeton réutilisé → 403), canal up ; reload en échec →
    ancien certificat remis et toujours servi, `lastError` remonté ; coupure de CD → reconnexion
    automatique ; révocation → 401, service intact.
  - **Centralisé (6b)** — le seul mode d'un agent (l'option par agent et sa route ont été retirées avec
    l'isolé) : CD émet par le socle
    (clé chiffrée, `consumerId` = l'agent) et **pousse** certificat + clé sur le canal mTLS — seul chemin
    de la clé, **scellée vers l'agent** depuis les lots E1-E2 (voir « Push CENTRAL scellé ») ; l'agent installe avec l'install atomique (paire vérifiée, échange, rollback). Horloge =
    celle du socle : `renewDue` → crochet `certificateStored` → poussée immédiate ; un tick de 15 min et
    chaque (re)connexion poussent ce que l'agent ne détient pas encore (empreinte rapportée). L'agent ne
    porte aucune horloge dans ce mode. Des noms identiques à un certificat CENTRAL existant le partagent
    (le socle est unique par noms + annuaire).
  - **Auto-update signé (6b)** — pouvoir concédé localement : l'agent n'applique un ordre de CD (bouton
    « Mettre à jour vers vX », version **précise**, jamais « la dernière ») que s'il est lancé avec
    `--allow-remote-update` ; l'opérateur du backend peut toujours `cd-agent update --version X`. Le
    manifeste (version, plateforme, sha256, `minVersion`) est signé **Ed25519 par la clé de release** —
    ni la CA agent ni `ENCRYPTION_KEY`, tenue hors ligne ; sa **publique est épinglée au build**
    (`-X main.releaseKey=`, sans clé = aucune mise à jour) et donnée à CD (`AGENT_RELEASE_PUBKEY`) qui ne
    liste/sert que les releases qui vérifient (téléchargement mTLS, agents actifs seulement). Contrôles
    côté agent : signature, plateforme, digest, version > courante et ≥ **plancher** (plus haute version
    confirmée, relevée par `minVersion`) ; `selftest` du nouveau binaire **avant** l'échange ; échange
    atomique (`.prev` gardé) + marqueur : si le nouveau ne remonte pas le canal (watchdog 2 min, ou 3
    démarrages non confirmés), l'ancien revient et le rollback est rapporté à CD.
  - **Rotation du certificat client (6b)** : dans les 30 j avant l'échéance (`--rotate-before`), nouvelle
    clé + CSR **sur l'agent**, CD re-signe sur le canal et garde en chevauchement l'empreinte du
    certificat de **la connexion qui demande** ; l'agent bascule, prouve une **nouvelle** connexion avec le
    nouveau, sinon revient à l'ancien (toujours accepté). Un aller-retour perdu ne verrouille jamais :
    l'ancien reste accepté jusqu'à ce que le nouveau serve une fois. Agent révoqué : pas de canal, pas de
    rotation (401).
  - **UI (6b)** : page agent `/agents/:id` (version courante / dernière signée, santé, services servis,
    mode, hôte, périmètre, révocation, bouton update) ; onglet « Agent de certificats » du backend
    (commande d'enregistrement) ; page service : « servi par l'agent X (vN, sain) » en lecture seule +
    lien, sans bouton update (l'unité versionnée est l'agent).
  - Banc 6b (dev, Pebble, vrai agent + nginx) : ordre refusé sans `--allow-remote-update` ; mise à jour
    distante 0.2.0 → 0.3.0 vérifiée, échangée, confirmée (plancher relevé) ; binaire signé qui ne démarre
    pas refusé au `selftest` ; downgrade refusé par CD **et** par l'agent ; CD « compromis » servant une
    release signée par une autre clé → rejetée par l'agent ; nouveau binaire sans canal → retour
    automatique à l'ancien (2 min) et rollback rapporté ; centralisé : poussée + installation atomique,
    renouvellement par le socle poussé à chaud, rollback sur reload en échec puis reprise ; rotation
    nominale (l'ancien retiré) et rotation **interrompue** sans verrouillage ; révocation (401, service
    intact) ; clé centralisée absente des journaux de CD et de l'agent, chiffrée en base.

  - **Pilotage du transport par l'agent (Track 2 brique 3, 5bd0e40)** — un certificat installé sur un
    backend lié à un service règle les jonctions **https** de ce service en **bridging strict** contre le
    nom du certificat (premier nom non wildcard, racines publiques, sans épinglage) : seulement si **toutes**
    les jonctions https du service sont sur le backend de l'agent, **après une sonde réussie**, jamais
    par-dessus un réglage manuel. L'origine est tracée par `ServiceBackend.verifyByAgent` (migration
    `20261107000000_strict_by_agent`) : une personne qui reprend la vérification à la main la remet à
    `false` (l'agent ne la réécrit plus) ; quand l'agent ne couvre plus le service, ce qu'il avait posé est
    retiré. Posture affichée « vérifié · par l'agent » (badge de transit, note `byAgent`).
    Code : `backend/src/ee/agent/agentTransport.ts` (sonde réutilisée, écriture propre à l'agent).
  - **Certificat du port 4245 rechargé à chaud (lot agent-4)** — le certificat serveur (signé par la CA
    des agents, rien à voir avec l'émission ACME) est réémis par `ensureAgentPki` quand il expire dans
    30 j ou que `AGENT_SERVER_NAMES` change : à une inscription, au contrôle périodique (6 h) du port en
    vie, ou par un autre processus API partageant la base. Le port en vie le prend par `setSecureContext` :
    les nouvelles poignées de main le présentent, les canaux établis restent ouverts — **plus de
    redémarrage de l'API**.

### Releases de cd-agent (6b)

1. **Une fois, hors ligne** : `cd-agent-release keygen -out <coffre>` → `release.key` (privée, jamais
   sur un serveur ni dans le CI) et `release.pub`. Variables : `CD_AGENT_RELEASE_PUBKEY` (CI, masquée)
   et `AGENT_RELEASE_PUBKEY` (CD) = le contenu de `release.pub`.
2. **Par version** : tag `agent-vX.Y.Z` → job `agent-release-build` (binaires `linux-amd64`/`arm64`
   épinglés + `SHA256SUMS`). Hors ligne : vérifier les sommes, puis
   `cd-agent-release sign -key release.key -binary cd-agent -version X.Y.Z -platform linux-amd64
   [-min-version …] -out <AGENT_RELEASES_DIR>` ; copier le répertoire produit sur CD.
3. `minVersion` : à poser quand une version antérieure est vulnérable — aucun agent ne redescendra
   en dessous une fois cette release confirmée.

### Décision prod à acter avec la bascule — exposition du port 4245

Le canal agent est un **bind direct** (hors nginx et hors VPN, par construction) : les backends **LAN**
l'atteignent en interne ; les backends **distants sans VPN** doivent l'atteindre depuis l'extérieur
(publication de `AGENT_PORT` + règle pare-feu, ou passthrough TCP par SNI au Master). `AGENT_PUBLIC_URL`
et `AGENT_SERVER_NAMES` doivent alors nommer l'adresse réellement composée par les agents. Rien n'est
publié par défaut ; à décider et documenter dans le runbook de bascule, pas dans le code.

### Lot C2-séc — brokeur et cran Dispatcher sûrs à activer (avant `DELEGATION_ENABLED`)

- **CNAME d'un consommateur brokeré** : jamais suivi vers une cible qu'il a choisie (pointé sur
  `_acme-challenge.<un domaine du hub>`, le brokeur y aurait écrit sa valeur → certificat de ce domaine
  émis pour lui). Seule délégation acceptée : la cible **dérivée par CD**,
  `<32 hex de sha256(nom)>.<acmeDelegationZone>` (`brokerDelegationTarget`), jamais un label
  `_acme-challenge` ; pas de zone de délégation → refus. La délégation **du socle** (tes propres
  domaines vers `_acme-challenge.<zone hub>`) est inchangée.
- **Domaines imbriqués** : l'appartenance d'un nom = son **domaine CD le plus spécifique**
  (`domainOwnership.ts`) ; un joker `*.d` couvrant un domaine étranger n'appartient à aucune portée.
  Appliqué au périmètre du brokeur (et donc à l'identité brokeur des Dispatchers et aux déploiements
  d'agent), à la portée `/certs` d'un Dispatcher et à celle du Master.
- **Contexte de credentials** : plus aucun état partagé dans `traefikService` ; chaque build porte son
  contexte jusqu'au conteneur qu'il crée. Le `docker-compose.yml` écrit et la prévisualisation ne
  listent que les **noms** des variables (valeurs uniquement à la création du conteneur).
- **Certificat remonté** (`reportCertificate`, HTTP et canal agent) : la chaîne doit mener à une CA de
  confiance (magasin système + `CERTS_ACME_CA_FILE` — y mettre les racines STAGING sur un banc
  staging) ; auto-signé, chaîne cassée ou non ancrée → 400.
- **Passthrough SNI** : noms validés et mis en minuscules (aussi à l'import YAML) ; les hôtes routés
  par `custom.yml` sont retranchés comme les domaines imbriqués.

### Lot C4-fiab — HA réparée, durcie ; tests isolés

- **Miroir standby** : écriture dans un ordre fixe — `certs/` d'abord, puis `dynamic/`, puis le reste ;
  toutes les empreintes vérifiées avant toute écriture (plus de `tls.yml` pointant des fichiers absents).
- **HA dégradée réparée** (réconciliation au démarrage / au déploiement) : un Master laissé
  `<master>-rollback` par une recréation interrompue est **restauré** s'il a disparu (appelé avant le saut
  « non déployé »), un `-rollback` périmé (> 10 min) retiré quand le Master tourne ; un réplica arrêté est
  redémarré ; un réplica sain laissé en MAINT/DRAIN revient dans le pool.
- **Identité, pas nom** : réplicas et edge ne sont retirés que s'ils portent les étiquettes de CD.
- **`removeStandby`** coupe le canal et purge les identités `standby:` orphelines ; `masterHa enable`
  exige `--replicas N` (erreur claire).
- **Priorité** : une route de contenu est toujours au-dessus du catch-all d'erreurs (schéma ≥ −999,
  plancher à la génération pour une valeur stockée).
- **Robustesse** : la synchro `tls.yml` saute un Master non déployé (son absence arrêtait la boucle).
- **Tests** : les suites base réelle qui modifient `AppSettings` prennent un verrou consultatif
  PostgreSQL (`tests/helpers/settingsLock.ts`) et posent leurs préconditions — le run complet passe de
  façon répétée avec `DELEGATION_DB_URL = CERTS_DB_URL`.
- **Reporté** : PROXY protocol du Dispatcher limité à son sous-réseau `cd-ctrl` — le sous-réseau n'existe
  qu'au déploiement, après la première génération statique (une seconde génération changerait la
  statique et exigerait une recréation) : à concevoir avec la provision des réseaux, pas en correctif.

### Lot C4-séc — la HA du Master sûre à activer (avant `masterReplicas ≥ 2`)

- **Edge** : jamais remplacé automatiquement (il tient seul les ports publics). Une spec changée au
  démarrage de l'API : image tirée **d'abord**, edge conservé (config rechargée à chaud), dérive signalée
  (`masterHa status` → `edgeDrift`). Le remplacement est le geste explicite `masterHa edge-recreate` :
  nouveau conteneur créé avant l'arrêt de l'ancien, une seule courte bascule des ports, l'ancien
  redémarré si le nouveau ne démarre pas.
- **`certsMaster disable`** refusé tant que la HA est configurée (`masterReplicas ≥ 2`) ou qu'un edge
  existe : `masterHa disable` d'abord.

### Lot C3-fiab — fiabilité et durcissement de l'agent ; décisions actées

- **Décision 1 (JS)** : changer `tlsTermination` ou `dispatcherCustody` est **réservé à l'admin** (un
  opérateur, scopé ou non, reçoit un 403 `ADMIN_ONLY` explicite ; l'UI montre le réglage en lecture
  seule avec la raison). La garde centrale fait sortir une clé de CD ; la terminaison change la topologie
  de confiance — le sens sûr, relâchable plus tard.
- **Centralisé** : une poussée identique au certificat installé ne recharge rien ; un certificat en échec
  n'est ni réinstallé ni re-poussé avant un backoff (15 min doublé, ≤ 6 h — côté agent et côté CD) :
  **un** redémarrage par tentative au plus ; un nouveau certificat ou un succès le lève.
- **Mises à jour** : confirmation en échec rapportée en échec ; un ordre sans réponse expire après 30 min
  (`agentTargetAt`), la raison affichée.
- **Durcissement** : versions comparées en SemVer (`rc.9 < rc.10`), version malformée refusée côté CD ;
  `Allowed` résout le chemin réel (un symlink n'est jamais suivi) ; `*.x` exige le SAN joker (un
  certificat d'apex ne suffit pas) ; limiteur d'enregistrement purgé — **il compte par adresse source :
  derrière un NAT, tout un site partage 10 enregistrements / 10 min**.

### Retrait du mode isolé des agents (28 oct. 2026) — décision JS : centralisé seulement

- **Ce qui disparaît** (agents seulement) : l'ACME propre de l'agent (`internal/acmeiso`, clé de compte
  `acme-account.key` qui n'est plus lue), le brokeur sur le canal (`present` / `cleanup` / `report`), l'état
  de réessai `isolated-pending.json`, la réconciliation à horloge d'agent, les drapeaux `--dns-resolver`,
  `--propagation-timeout`, `--renew-before` (retrait sec, 0 agent déployé), la route `PUT
  /api/agent/agents/:id/custody` et le sélecteur de garde de l'UI. Un agent est inscrit et ses déploiements
  créés en `CENTRAL` ; migration `20261111000000_agents_central_only` (données : agents et déploiements
  encore `ISOLATED` → `CENTRAL`, comptes prod 0/0/0). Lots S1, F1, migration, G1.
- **Ce qui reste** : le brokeur et ses routes HTTP, l'énumération `CertCustody`, la garde `ISOLATED` des
  Dispatchers, hôtes de secours et clients DNS-01 (et son choix dans « Nouveau client DNS-01 »). Côté agent :
  canal, pong, file de renvoi des `status`, installation atomique, rotation, mises à jour, mirror.
- **Compromis assumé** : pour un agent, la clé privée **ne reste plus sur le backend**. CD la génère, la
  garde **chiffrée en base** (`IssuedCertificate.keyEnc`, `ENCRYPTION_KEY`) et la **pousse dans le canal
  mTLS, scellée vers l'agent** (lots E1-E2, ci-dessous) ; elle n'est jamais écrite pour le Master. En
  échange : une seule horloge (le socle), aucune sortie ACME depuis les backends, plus de dépendance de
  l'agent à `DELEGATION_ENABLED`, un échec d'installation ne coûte jamais de commande ACME (le certificat
  et sa clé restent en base, CD repousse au tick de 15 min et à chaque reconnexion).

### Push CENTRAL scellé vers l'agent (lots E1-E2, 29 oct. 2026)

- **Ce que c'est** : la clé privée du certificat de service n'est **plus jamais sérialisée en clair** dans la
  trame `certificate`. CD la déchiffre de `keyEnc` (inchangé) puis la **scelle** (ECIES) vers la clé du certificat
  client mTLS **de la connexion même** où il pousse — **option A** : P-256, usage `keyAgreement` déjà déclaré par la
  CA des agents, clé née sur le backend ; lue à l'identification (`identify`), gardée par le registre, revérifiée à
  chaque trame (lot C3). Sans clé utilisable : **rien n'est poussé** (jamais de repli en clair).
- **Contrat v1** (`backend/src/ee/agent/agentSeal.ts` ↔ `ee/agent/internal/agent/seal.go`, bibliothèque standard des
  deux côtés, pas de `x/crypto`) : ECDH éphémère → HKDF-SHA256 (sans sel, `info = centraldispatch/agent-seal/v1`,
  32 octets) → AES-256-GCM (nonce 12 octets) ; AAD = `cd-agent-seal-v1\n<agentId>\n<deploymentId>\n<empreinte>\n<ts>` ;
  trame : `sealed = { v: 1, rcpt, epk, nonce, ct, ts }` à la place de `keyPem`. Un **vecteur partagé**
  (`agent-seal-v1.json`, produit par `sealForAgent`) est rejoué par les tests des deux côtés.
- **Côté agent** : ouverture avec la clé courante ou la **précédente** (chevauchement de rotation, choisie par
  `rcpt`) ; **refus** d'une clé en clair, d'une trame sans sceau, d'une empreinte qui ne nomme pas le certificat,
  d'un certificat plus ancien que l'installé, d'une AAD incohérente — chaque refus signalé à CD ; l'installation
  atomique (`install.Apply`) inchangée.
- **Ce que ça couvre** : aucune clé en clair dans une trame, une capture, un tampon WebSocket ou un journal ; un
  chiffré **lié à l'agent** et à son contexte — inutile à un autre agent ou à un intermédiaire, y compris si le port
  4245 passe un jour par un relais (passthrough SNI au Master).
- **Ce que ça ne couvre pas** : CD **génère** la clé à l'émission et la tient en mémoire le temps de la sceller —
  intrinsèque au mode centralisé (voir le compromis ci-dessus). Le mTLS se terminant dans le processus de l'API, le
  gain est une défense en profondeur, pas un secret retiré à CD. Le vrai bout-en-bout (clé née sur l'agent, CSR
  émise par CD) toucherait l'émission — écarté (ce serait l'isolé retiré).
- **Évolution possible (option B)** : une clé de chiffrement **dédiée** (séparée de la clé de signature TLS),
  générée à l'enrôlement et remontée avec la CSR — demande une colonne (`CertConsumer`, migration `ee`) et l'extension
  de l'enrôlement et de la rotation. À faire si un audit exige la séparation des usages.

### Backlog

- **Cas d'usage 6 en garde centralisée + HTTP-01** (décision 2, JS) : `centralService` impose le DNS-01
  à l'émission centralisée d'un agent. Pour un backend joignable seulement en HTTP-01, il faudrait que CD
  réponde au défi pour un nom servi par le backend (relais du chemin `/.well-known/acme-challenge/` du
  backend vers `cd-certs`, ou réponse par l'agent). Capacité manquante, pas un défaut : depuis le retrait
  du mode isolé des agents, un backend qui n'est joignable qu'en HTTP-01 n'a **aucun** chemin d'agent —
  ses noms doivent passer en DNS-01 (délégation `_acme-challenge` vers le hub). Toucherait l'émission et
  le chemin des défis (chaîne interdite) : arbitrage JS.

### Lot C3-séc — l'agent backend sûr à activer (avant `AGENT_ENABLED`)

- **Canal** : chaque trame (ping et hello compris) revérifie le certificat de la connexion — encore le
  certificat courant de l'agent (ou le précédent pendant le chevauchement de rotation), non expiré —
  sinon le canal est coupé (4001). Rotation acceptée **depuis le certificat courant seulement**.
  Ré-inscription et révocation effacent `agentPrevFingerprint` et coupent le canal ouvert.
- **Reload** : `--allow-container` / `--allow-unit` (refus par défaut), `*.target` refusé (agent et CD).
- **Routes génériques** : `rotate` ne dé-révoque jamais (409) ; `revoke` coupe le canal.
- **Clés** : `IssuedCertificate.owner` (consommateur, `""` pour CD) entre dans la clé d'unicité — un
  certificat d'agent n'écrase ni ne partage jamais celui du Master ; le Master (et donc ses hôtes
  standby, et les Dispatchers) ne matérialisent que les certificats de CD (`servedRows` : `owner = ''`).
- **Poussée centralisée** : le certificat de l'agent seulement, périmètre re-contrôlé à chaque émission
  et poussée ; le renouvellement quotidien saute (et signale) un agent révoqué ou hors périmètre.
- **Brokeur sur le canal** : retiré avec le mode isolé — le canal agent ne porte plus aucune requête
  brokeur (`present` / `cleanup` / `report` → « unknown request ») ; un agent n'a donc plus besoin de
  `DELEGATION_ENABLED`. `/api/agent/services/:id` derrière `services:read`.

### Lot C2-fiab — le cran Dispatcher utilisable (avant `DELEGATION_ENABLED`)

- **Bascule sans trou** : `Domain.tlsTermination` = le souhait, `tlsTerminationActive` = où le TLS se
  termine **maintenant** (le Master suit celui-ci). La bascule (`dispatcherTls/handover.ts`, toutes les
  30 s et juste après un changement) : vers le Dispatcher — recréé **automatiquement** si sa statique
  l'exige (son `:443`), il obtient son certificat pendant que le Master termine encore (le chemin de défi
  `:80` lui est relayé), puis le Master passe en passthrough ; retour au Master — le passthrough reste
  jusqu'à ce que le Master détienne le certificat (son `acme.json`, ou le store en mode fichiers), puis
  il est retiré. « Détient » = chaque nom requis, valide encore un jour, lu sur disque/en base. À chaque
  inversion le Master est régénéré **d'abord** ; le Dispatcher garde ses routeurs en clair pendant toute
  bascule (ni boucle de redirection, ni routeur TLS manquant). `certsMaster status` → `dispatchers`.
- **HTTP-01** : un domaine entièrement au Dispatcher ne fait plus déclarer de résolveur HTTP au Master
  (c'était la cause de l'interception). HTTP-01 par le Dispatcher pendant que le Master répond lui-même
  → **refus** (plus un avertissement), y compris un domaine per-host remis au Dispatcher tant que le
  Master le termine encore ; garde inverse côté Master (domaine per-host ajouté). Mode fichiers : sans objet.
- **CENTRAL + `HTTP_PER_HOST`** : refusé (le défi irait au Dispatcher, la réponse est chez CD).
- **Staging** : terminaison refusée là où la production est attendue ; les résolveurs du Dispatcher et
  l'annuaire de l'agent utilisent la production du Master dans ce cas (`directoryFor`).
- **Identité brokeur** : le conteneur porte l'empreinte du secret reçu (`centraldispatch.broker-identity`)
  → une rotation (changement d'`ENCRYPTION_KEY` : le secret illisible est désormais **effectivement**
  tourné — `decrypt` levait et l'env tombait à vide) est une dérive `broker-identity` visible, et le
  Dispatcher est **recréé automatiquement** ; une révocation est rapportée (statut, dernier refus).
- **Canal brokeur** : le réseau `cd-acme-<dispatcher>` rejoint l'**API** (`cd-api`), pas le cert-manager
  — régression du lot CM corrigée.
- **Brokeur** : 401 d'un consommateur connu et 403 hors périmètre tracés et audités ; un même nom
  re-présenté dans l'heure compte l'essai précédent en échec (la limite par nom revit) ; quota quotidien
  ∝ périmètre (max(20, 4 × domaines)) ; même valeur re-présentée = idempotent (plus de 500), par un autre
  consommateur = 409 ; purge des TXT orphelins ligne par ligne (identifiant disparu → oublié).

### Lot CM — le cert-manager, conteneur dédié (cœur, avant la bascule)

Le moteur de certificats quitte le processus API : conteneur **`cd-certs`** (image de l'API, rôle
`CD_ROLE=cert-manager`, `src/certManager/main.ts`), créé par l'API au démarrage — même patron que
`‹master›-errors`, sans ses deux pièges :
- **image d'abord** (tirée si absente) avant de toucher un conteneur ; jamais de suppression avant que
  le remplaçant puisse être créé ;
- **dérive corrigée au démarrage de l'API** (empreinte de spec ≠ : nouvelle image, réglage changé, ou les
  deux — tous dérivés du conteneur API) par le même geste que `certsMaster cert-manager-recreate` / le
  bouton UI : le nouveau conteneur démarre **avant** que l'ancien soit retiré, puis il est renommé ; un
  `cd-certs-next` résiduel est retiré d'abord. Un **échec** est enregistré (`CertManagerState.driftReason`)
  et affiché sur le tableau de bord et la page TLS / SSL. *(Historique : à l'origine la dérive n'était que
  signalée ; le lot de nuit 4 recréait la seule dérive d'image « pure » — une release qui changeait le
  gabarit de la spec laissait `cd-certs` sur l'ancienne image, cas réel au déploiement 3.0.0.)*

Ce qu'il fait (le **renouveleur unique** — le verrou C1 reste, défense en profondeur) : planificateur
03:17 + rattrapage 15 min, jobs, HTTP-01 (`:3100`, alias `cd-certs` sur `cd-acme-*` : le routeur `:80`
ACME du Master pointe désormais vers lui), écriture de `/certs/cd` et de `tls.yml` (réconciliation
60 s + job `SYNC_TLS`), santé (`GET /health` + battement 30 s dans `cert_manager_state` : certificats
gérés, servis par Master, prochaine échéance, échecs, file). Il n'a **pas** de socket Docker : la
source TLS en vigueur d'un Master est lue dans le marqueur `tls-source` écrit à la création du conteneur
(à côté de `traefik.yml`, jamais monté dans Traefik ; rétro-rempli depuis l'étiquette au démarrage de
l'API) ; inconnue (conteneur plus ancien que les deux) → rien n'est retiré.

L'API n'exécute plus le moteur : aucun planificateur de certificats, `issueAndStore` devient un job
`ISSUE` attendu (l'émission centrale des agents passe par là sans toucher `ee/`), la génération de
config demande un `SYNC_TLS`, `certsMaster issue-missing` / `enable` / `disable` écrivent des jobs et
les attendent (`enable` refusé si `cd-certs` ne bat pas). Elle **lit** (`/api/cert-manager`, section
« Cert-manager » des réglages) et **suit** : certificat CENTRAL stocké → Dispatchers régénérés + poussée
agent (Docker et le canal agent restent dans l'API) ; `cd-certs` nécessaire mais muet → alerte.
Brokeur (lot 4) et canal agent (lot 6) restent dans l'API. **Inerte** émetteur coupé : ni planification
ni émission ; il garde seulement les fichiers des Masters alignés sur le mode en vigueur (un rollback doit
aboutir). `CERT_ENGINE=local` garde le moteur en processus (suites de tests ; installation sans Docker).

## 10. Runbook de bascule prod (étape 2) — gaté

**Ne pas exécuter avant** : (a) le socle prouvé contre le **vrai OVH en Let's Encrypt staging** ;
(b) un **snapshot** de la machine. Commandes dans le conteneur API :
`node dist/cli/certsMaster.js <commande>`. Lot CM : `status` → `certManager.alive` et `active` vrais,
`drift` nul (sinon `cert-manager-recreate`) — c'est `cd-certs` qui émet, écrit `tls.yml` et renouvelle.

1. **Snapshot** de la machine (rollback complet).
2. Mettre de côté `acme*.json` et `traefik.yml` du Master (ils ne sont jamais supprimés par CD).
3. Déployer l'image ; dans le `.env` versionné : `EXP02_WILDCARD_ISSUER=1`,
   `CERTS_ACME_DIRECTORY=production` (sinon les certificats importés, de l'annuaire production,
   ne sont ni servis ni renouvelés). Garde (lot C1) : `import --apply` et `issue-missing` refusent
   des certificats d'un autre annuaire, ou STAGING là où la production est attendue (`acmeServer`
   du Master en production, ou certificats production stockés) ; `issue-missing --allow-staging`
   pour un banc. Mode fichiers avec l'émetteur coupé : alerte au démarrage puis chaque jour (log +
   notification « renouvellement échoué ») — rien ne renouvellerait les certificats servis.
4. `status` puis `import` (à blanc) : vérifier la liste, les `skipped` et `inRenewalWindow`.
5. `import --apply` puis `status` : `uncovered` doit être vide (sinon `issue-missing`).
6. `enable` (refusé si un nom du périmètre n'est pas couvert) : le Master sert les fichiers à chaud.
7. **Recréer le Master immédiatement** (empreinte changée : resolvers, identifiants, volume) — sans
   ça Traefik et CD pourraient renouveler en parallèle, et le HTTP-01 de CD n'aboutit pas.
8. Vérifs : chaque domaine en HTTPS avec le **bon** certificat (jamais `TRAEFIK DEFAULT CERT`), un
   SNI inconnu reçoit le certificat par défaut, `GET /.well-known/acme-challenge/x` sur `:80`
   répond `Not found` **du cert-manager** (en-têtes `Cache-Control: no-store` + `nosniff`), `docker
   inspect` du Master sans `/letsencrypt` ni `OVH_*`.
   `status` → `renewalFailing` vide (sinon `lastError` / `renewFailures` disent pourquoi).
9. Pépin : `disable` (repasse en TRAEFIK_ACME **puis recrée le Master** et régénère ; l'ancien
   `acme.json` est resté en place), ou restaurer le snapshot. Pas de trou : tant que le conteneur
   en marche porte l'étiquette `centraldispatch.tls-source=CD_FILES`, `tls.yml` et les routers
   `tls: {}` restent servis ; ils ne partent qu'après la recréation. **HA active : `masterHa disable`
   d'abord** — `disable` le refuse lui-même (lot C4 : `masterReplicas ≥ 2` ou edge présent → refus).

## 11. Activer la HA une machine (étape 3) — après l'étape 2

Prérequis : le Master sert les fichiers (`certsMaster status` → `CD_FILES`), aucun entrypoint UDP.
`node dist/ee/masterHa/masterHaCli.js <commande>` dans le conteneur API (édition complète) :
1. `status` ; puis `enable --replicas 2` : réplicas créés, puis le Master libère les ports hôte et
   `cd-edge` les prend (coupure unique ~2 s), puis rolling du Master derrière `cd-edge`.
2. Vérifs : `status` → chaque réplica `UP` dans chaque backend ; `docker ps` → seul `‹master›-edge`
   publie les ports publics ; un domaine en HTTPS avec le bon certificat ; l'IP client réelle dans
   les en-têtes vus par les backends.
3. Les recréations / mises à jour du Master (UI ou planificateur) passent alors en rolling.
4. Retour : `disable` (coupure unique ~3 s), le Master unique reprend les ports hôte.

## 12. Étape 5 — HA multi-machine du data-plane (`ee/masterHa/standby/`)

**Partie A livrée et éprouvée en dev (simulation deux hôtes) ; partie B (VIP réel) en attente d'un
second hôte et de la décision VRRP / DNS.** Data-plane seulement : panne du primaire → le trafic est
servi par le standby ; émission, renouvellement et UI sont en pause jusqu'au retour du primaire.
**La HA du control-plane (Postgres répliqué + élection de leader applicative) est un programme
ultérieur distinct, non traité ici.**

- **Prérequis** : HA une machine du lot 3 active (`CD_FILES`, ≥ 2 réplicas, `cd-edge`) et module
  agent (`AGENT_ENABLED`) — le canal du standby est celui de l'agent.
- **Hôte standby** = un `cd-agent` enregistré comme standby d'**un** Master (`HaStandbyHost` +
  `CertConsumer` sans périmètre brokeur ; migration Pro `20261026000000_ha_standby_hosts`), lancé avec
  `--mirror-root` (consentement de son opérateur ; sans lui, refus).
  `masterHaCli standby add --name N [--replicas R]` (commande d'enregistrement) · `list` · `remove` ·
  `kit --name N --out DIR [--mirror-root /srv/cd-standby]`.
- **Miroir** (canal mTLS de l'agent) : toutes les 10 s, tant que le digest diffère, CD envoie le
  manifeste (chemin, sha256, mode) ; l'agent ne récupère que ce qui diffère (`mirror-fetch`), écrit de
  façon atomique (clés 0600, propriétaire 2000:2000), supprime le périmé, rapporte le digest
  (`mirror-status`). **Liste fermée** : `traefik.yml`, `dynamic/*.yml`, `certs/cd/*.crt|key` — jamais
  la base, la CA agent ni `ENCRYPTION_KEY` ; un agent de backend ne peut rien récupérer. Les clés des
  certificats servis transitent (compromis assumé du miroir, sur mTLS seulement). Le répertoire
  dynamique se recharge à chaud ; un changement de `traefik.yml` demande de recréer les réplicas standby.
- **Kit standby** (appliqué par l'opérateur : `docker compose up -d`) : réplicas `‹master›-sbN`
  (non-root, lecture seule sur le miroir), `‹master›-edge` HAProxy sur un `cd-edge-‹master›` local au
  **même sous-réseau** que sur le primaire (le static miroir n'accepte le PROXY v2 que de lui), pages
  d'erreur locales, overlays `cd-xh-*` externes.
- **Overlay (décision)** : réseaux **Docker Swarm overlay chiffrés et attachables, un par Dispatcher**
  (`cd-xh-‹dispatcher›`), **en plus** des `cd-ctrl-*` (rien de recréé, pas de migration ni de coupure,
  isolation par Dispatcher conservée) ; les noms de conteneurs se résolvent d'un hôte à l'autre → la
  config dynamique est **identique** sur les deux hôtes (le miroir est une copie). Réconciliation toutes
  les 60 s pour les Masters ayant un standby (Dispatchers, WAF, réplicas du primaire). **Impact** :
  mode swarm sur les démons des hôtes (`docker swarm init` / `join`), ports 2377/tcp, 7946/tcp+udp,
  4789/udp entre hôtes, **3 managers recommandés** (un manager unique perdu = les attachements existants
  restent, mais un conteneur redémarré ne peut plus rejoindre l'overlay). **Les Dispatchers hébergés
  sur le primaire tombent avec lui** : le data-plane HA protège les domaines du Master lui-même (backends
  externes) et ceux des Dispatchers placés sur d'autres hôtes.
- **Banc A (dev)** : deux démons Docker-in-Docker en swarm (le démon dev n'est jamais mis en swarm).
  Overlay `cd-xh-*` créé par le code de CD sur l'hôte « primaire » (overlay, attachable, chiffré) ;
  agent standby enregistré, miroir des 5 fichiers (clé 0600, 2000:2000) ; kit déployé ; requête HTTPS
  sur l'edge standby → certificat **issu du miroir**, routée vers le Dispatcher de l'autre hôte **via
  l'overlay** ; renouvellement sur le primaire → synchro **incrémentale** (3 fichiers), ancien couple
  supprimé, nouveau servi **sans redémarrage** ; `ENCRYPTION_KEY`, URL de la base et clé de la CA agent
  absentes de l'hôte standby ; control-plane coupé → le standby sert toujours. Défaut trouvé et corrigé :
  le répertoire du socket d'admin HAProxy du kit (tmpfs à l'uid de HAProxy, durcissement du lot 3).

### Partie B — runbook (deux hôtes réels, décision à acter)

1. **Choix** : **keepalived / VRRP** (recommandé, même segment L2 : VIP flottant entre les deux `cd-edge`,
   bascule sous la seconde) ou **bascule DNS** (A-records sous health-check, cross-site mais lente : TTL,
   caches). Le miroir et l'overlay sont identiques dans les deux cas.
2. **VRRP** : keepalived sur chaque hôte, priorité plus haute sur le primaire, `track_script` = santé du
   `cd-edge` local (ex. `/ping` d'un réplica via l'edge, ou l'état du conteneur) ; `nopreempt` ou
   `preempt_delay` pour un retour maîtrisé ; authentification VRRP.
3. **Preuve** : couper le primaire → le VIP passe sur le standby → mesurer le temps de bascule et l'effet
   sur les connexions en cours (les connexions TCP en vol vers le primaire sont perdues ; les nouvelles
   passent) ; retour du primaire sans split-brain (une seule annonce du VIP, vérifiée côté réseau).
4. Exposer le port agent 4245 du primaire au standby (même décision que §« Décision prod … 4245 »).

