# Design — UI de gestion des certificats & HA

Statut : **livré** (UI-1 → UI-4c, oct. 2026) — document de cadrage conservé pour l'architecture de
l'information ; les mentions « absent » / « vide » / « plus tard » ci-dessous décrivent l'état **d'avant**
les lots, voir la note de chaque surface. Pendant UI de `ha-certs.md`.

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

Rendre **lisible** le nouveau modèle de certs, et le **gérer depuis l'UI** plutôt que la CLI.
L'utilisateur doit voir d'un coup d'œil : **qui émet**, **où vit la clé**, **où le TLS se termine**,
**quel état** (valide / en renouvellement / en échec / proche expiration).

## 2. Principes directeurs

- **La localisation de la clé est l'info reine.** Isolé (clé chez le consommateur, jamais transité)
  vs centralisé (CD la détient, chiffrée) : lisible **sans cliquer**.
- **Le flux de signature est une COUCHE de la topologie existante** (canvas), **pas un schéma
  séparé** à maintenir.
- **Beaucoup de l'UI, c'est brancher de l'API/données qui existent déjà** (la recon l'a montré) —
  pas tout réinventer.
- **Frontière cœur / `ee`** respectée par l'UI comme par le code : les surfaces `ee` sont gardées
  par leurs flags.
- **CSS en unités relatives** (rem, %, clamp, vw) — **jamais px/mm**. **i18n FR/EN** systématique
  (le projet est bilingue).

## 3. Objets & vocabulaire (à employer de façon cohérente partout)

- **Certificat** (`IssuedCertificate`) : noms, `notAfter`, émetteur, mode (DNS-01 / HTTP-01),
  **owner** (CD vs consommateur), **custody** (`ISOLATED` / `CENTRAL`), **cran** (`tlsTermination` :
  MASTER / DISPATCHER / BACKEND), série/empreinte, état.
- **cert-manager** (`cd-certs`) : le conteneur émetteur (santé, heartbeat, jobs, dérive).
- **CertConsumer** : identité machine brokeur (jeton, périmètre, révocation).
- **Agent** : agent backend (version, santé, déploiements, custody).
- **HA** : edge, réplicas, standby, rolling.

## 4. Les surfaces (quoi construire — cœur d'abord)

### Cœur
- **A. Inventaire des certificats** — liste `IssuedCertificate` : noms, **badge d'expiration**
  (`notAfter`), émetteur, mode, **owner**, **custody**, **cran**, **état** (valide / renew en cours /
  **échec** via `renewalFailing` + `lastError` + `renewFailures` câblés en C1), série. Filtres + tri
  (expiration, état, cran). **Route cœur à créer** (manquante aujourd'hui).
- **B. Détail d'un certificat** — tout le dessus + **série/empreinte** (déjà reçue par le panneau
  « cert en ligne », jamais affichée) + **historique** (`CertIssuanceLog`) + **rate-limit restant** +
  journaux ACME filtrés (existent).
- **C. Actions de cycle de vie** — **émettre**, **renouveler maintenant**, **émettre les manquants**,
  **re-vérifier le scan** (`triggerCertCheck()` existe, sans route). **Bascule `masterTlsSource` /
  preflight / import `acme.json`** depuis l'UI (aujourd'hui CLI only), avec les **gardes remontées en
  UI** (annuaire ACME C1, garde HA C4). **Révoquer** : grisé/absent tant que le socle ne sait pas
  révoquer (backlog) — l'indiquer, ne pas feindre.
- **D. Observabilité** — bannière/état `renewalFailing` / `lastError` / `nextAttemptAt` ; **section
  cert-manager** (santé, heartbeat, dérive, jobs — déjà amorcée au lot CM, à étoffer) ; proche
  expiration.

### `ee` (gardées par leurs flags)
- **E. Gestion CertConsumer + brokeur** (`ee/delegation`) : jetons, périmètre, révocation, journal
  403/audit. *Livré (UI-4a) :* `CertConsumersSection`, routable `/settings/certificates/consumers` mais
  **hors navigation** depuis 57e078d6 (différé vers un futur espace agents / VPN Pro).
- **F. Édition agent** (`ee/agent`) : périmètre + déploiements. *Livré (UI-4b) :* page agent `/agents/:id`
  (édition admin-only) ; **pas de liste des agents** ni d'entrée de menu (on y arrive depuis le backend
  ou le service).
- **G. État HA** (`ee/masterHa`) : edge, réplicas, standby, **rolling en cours**, dérive edge. *Livré
  (UI-4c) :* router `/api/master-ha` + recréation de l'edge (admin).

## 5. La couche certs du canvas (le « placer intelligent »)

Le canvas existe (`canvasBuildNodes.ts`, 3 requêtes `/traefik/instances` + `/domains` + `/services`,
rafraîchi 5 min + SSE ; sondes latence/stats/flux). On **pose une couche** dessus, activable par un
**toggle « couche certs »** :

- **Badge par nœud domaine** : `CertStateBadge` **existe déjà** → trivial.
- **Marqueur de localisation de clé** : sur **CD** si central, **sur le consommateur** si isolé ; en
  isolé la ligne CD→consommateur **ne porte aucune clé** (brokerage + cert public seulement). Un **agent**
  est toujours central depuis le retrait de son mode isolé (oct. 2026) : sa ligne porte toujours la clé — scellée vers
  l'agent (lots E1-E2), jamais en clair dans la trame.
  `tlsTermination` + `dispatcherCustody` **sont déjà dans `/domains`** mais **pas encore propagés**
  aux blocs domaine du canvas → à propager.
- **Chemin d'émission surligné à la sélection** : origine **cd-certs** → **brokeur DNS-01** ou
  **HTTP-01** → **nœud qui termine** (cadenas). Exige une **route cœur** pour les lignes
  `IssuedCertificate` et une **route `ee`** pour l'état HA.
- **Nouveaux types de nœud** : **cert-manager** (cœur, livré UI-3b), et plus tard **agent/backend**
  (`ee`) — l'agent n'a aujourd'hui qu'une superposition sur le canvas (`AgentCanvasOverlay`), pas de nœud.
- **Pas de sur-sondage** : les certs ne sont **pas** sondés en direct ; on lit le **scan quotidien**
  + le **`/health` du cert-manager**. Ne pas ajouter une sonde TLS par domaine au canvas.

## 6. Frontière open-core

- **Cœur** : inventaire, détail, actions socle, observabilité cert-manager, **couche canvas de base**
  (cran Master).
- **`ee/delegation`** : CertConsumer / brokeur. **`ee/agent`** : édition agent. **`ee/masterHa`** :
  état HA. L'UI **gate** ces surfaces derrière les flags, comme le code.

## 7. Découpage proposé (à cadrer ensuite, un lot à la fois)

1. **UI-1 (cœur)** — **inventaire + détail**. Le gros du « brancher l'existant » (série déjà reçue,
   `CertIssuanceLog`, journaux ACME). Route d'inventaire à créer.
2. **UI-2 (cœur)** — **actions de cycle de vie** (émettre / renouveler / manquants / re-vérifier) +
   **bascule/import depuis l'UI** avec gardes + **observabilité** (`renewalFailing`, cert-manager).
3. **UI-3 (cœur, puis `ee`)** — **couche canvas** : badge + **localisation de clé** d'abord, **chemin
   d'émission** ensuite (quand la route d'inventaire de UI-1 existe).
4. **UI-4 (`ee`)** — **CertConsumer/brokeur** + **édition agent** + **état HA** (router `masterHa`).

Ordre : la **base cœur (UI-1/2)** sert le Master en prod qu'on vise ; le **canvas (UI-3)** s'appuie
sur UI-1 ; les **surfaces `ee` (UI-4)** viennent avec l'activation de chaque module.

## 8. Discipline

- **Diff-first**, **STOP avant commit**, sans trailer, non poussé.
- **CSS relatif** (jamais px/mm), **i18n FR/EN**, suivre la frontière cœur / `ee`.
- Réutiliser l'existant (`CertStateBadge`, panneau « cert en ligne », section cert-manager) plutôt
  que dupliquer.

## 9. Annexe — écarts constatés dans le code (vérifiés le 12 oct. 2026, à arbitrer avant UI-1)

Confirmés tels quels : `CertStateBadge` (`components/nodes/nodeBadges.tsx`, utilisé par
`DomainNode` / `DomainBlockNode`) ; `triggerCertCheck()` (`schedulerService.ts`) sans route ; router
`masterHa` vide ; `agentApi` sans périmètre ni déploiements ; `tlsTermination` / `dispatcherCustody`
absents du canvas ; canvas rafraîchi toutes les 5 min (`CANVAS_REFETCH_MS`).

À corriger ou préciser dans le modèle :

1. **Cran `BACKEND` inexistant.** `TlsTermination` = `MASTER | DISPATCHER` seulement. Un certificat
   d'agent n'a pas de cran : il est identifié par son **owner** (consommateur) et son déploiement.
   Proposition : cran = MASTER / DISPATCHER pour les certificats de CD, « Backend (agent) » affiché
   à partir de l'owner, sans valeur d'énumération nouvelle.
2. **Le cran n'est pas une colonne d'`IssuedCertificate`.** Il se déduit du domaine CD **le plus
   spécifique** des noms (`domainOwnership.ts`, C2) → `Domain.tlsTermination`. Depuis C2 il y a
   **deux** valeurs : le souhait (`tlsTermination`) et l'effectif (`tlsTerminationActive`) — l'UI doit
   montrer une **bascule en cours** (« vers le Dispatcher, en attente du certificat »).
3. **« Route d'inventaire manquante » : partiellement.** Depuis le lot CM, `GET /api/cert-manager`
   renvoie déjà les `IssuedCertificate` (noms, annuaire, mode, custody, consumerId, `notAfter`,
   `renewFailures`, `lastError`, `nextAttemptAt`) et les jobs, et la section « Cert-manager » des
   réglages les affiche avec « Renouveler ». Ce qui manque : filtres / tri / pagination côté serveur,
   l'`owner` explicite, le cran déduit, l'historique. UI-1 étend ou remplace cette route plutôt que
   d'en créer une concurrente.
4. **Actions déjà en jobs.** `RENEW`, `ISSUE_MISSING`, `SYNC_TLS` existent (`cert_jobs`, exécutés par
   `cd-certs`) avec leur route (`POST /api/cert-manager/jobs`). « Émettre » (un jeu de noms libre) n'a
   pas de job dédié côté UI (`ISSUE` existe, utilisé par l'API interne). La bascule
   `enable` / `disable` / `import` reste CLI-only.
5. **Série / empreinte.** La sonde « cert en ligne » (`tlsProbe.ts`) renvoie la **série**
   (`serialNumber`, typée dans `LiveCertPanel.tsx` mais non affichée) ; **pas d'empreinte**. L'empreinte
   SHA-256 est en base (`IssuedCertificate.fingerprint`). « Émetteur » : seule la sonde le connaît (CN
   de l'AC) ; la base ne stocke que l'annuaire ACME (`directory`) et l'owner.
6. **Décision 1 (C3).** Changer `tlsTermination` / `dispatcherCustody` est **réservé à l'admin** (403
   `ADMIN_ONLY`) : les actions de cran et de garde de l'UI doivent suivre (lecture seule sinon), comme
   `TerminationSection` le fait déjà.
7. **Révocation.** Confirmé : le socle ne sait pas révoquer — le bouton reste absent / grisé avec la
   raison (backlog).
