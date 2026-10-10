# Design — HA du Master & gestion centralisée des certificats

Statut : **cible validée**, à exécuter par étapes. Ce document fige l'architecture décidée ;
chaque lot s'y réfère.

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
6. **TLS au backend** : cert émis par DNS-01 (clé au backend, isolé) ou par le Dispatcher en
   HTTP-01 puis poussé via l'agent (clé transite, centralisé). Reload service. Bout en bout.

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
   relais brokeur VPN, agent backend (isolé défaut / centralisé option).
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

La **HA/clustering** est un candidat **Pro / `ee`** (Pangolin la met en Enterprise). Le socle
d'émission reste **cœur** (c'est l'infra de base) ; le cloisonnement multi-tenant du brokeur
relève de `ee/delegation`.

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

## 10. Runbook de bascule prod (étape 2) — gaté

**Ne pas exécuter avant** : (a) le socle prouvé contre le **vrai OVH en Let's Encrypt staging** ;
(b) un **snapshot** de la machine. Commandes dans le conteneur API :
`node dist/cli/certsMaster.js <commande>`.

1. **Snapshot** de la machine (rollback complet).
2. Mettre de côté `acme*.json` et `traefik.yml` du Master (ils ne sont jamais supprimés par CD).
3. Déployer l'image ; dans le `.env` versionné : `EXP02_WILDCARD_ISSUER=1`,
   `CERTS_ACME_DIRECTORY=production` (sinon les certificats importés, de l'annuaire production,
   ne sont ni servis ni renouvelés).
4. `status` puis `import` (à blanc) : vérifier la liste, les `skipped` et `inRenewalWindow`.
5. `import --apply` puis `status` : `uncovered` doit être vide (sinon `issue-missing`).
6. `enable` (refusé si un nom du périmètre n'est pas couvert) : le Master sert les fichiers à chaud.
7. **Recréer le Master immédiatement** (empreinte changée : resolvers, identifiants, volume) — sans
   ça Traefik et CD pourraient renouveler en parallèle, et le HTTP-01 de CD n'aboutit pas.
8. Vérifs : chaque domaine en HTTPS avec le **bon** certificat (jamais `TRAEFIK DEFAULT CERT`), un
   SNI inconnu reçoit le certificat par défaut, `GET /.well-known/acme-challenge/x` sur `:80`
   répond `Not found` **de CD**, `docker inspect` du Master sans `/letsencrypt` ni `OVH_*`.
9. Pépin : `disable` + recréation (l'ancien `acme.json` est resté en place), ou restaurer le snapshot.

