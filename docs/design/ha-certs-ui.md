# Design — UI de gestion des certificats & HA

Statut : **draft à valider**. Pendant UI de `ha-certs.md`. Fige l'**architecture de l'information**
avant de cadrer les lots d'UI, pour ne pas coder des écrans avant d'avoir figé le modèle.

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
  403/audit. **API complète, aucun front.**
- **F. Édition agent** (`ee/agent`) : périmètre + déploiements (API existe, **absente d'`agentApi`**),
  à ajouter à la page agent existante.
- **G. État HA** (`ee/masterHa`) : edge, réplicas, standby, **rolling en cours**, dérive edge. **Le
  router `masterHa` est vide**, à remplir.

## 5. La couche certs du canvas (le « placer intelligent »)

Le canvas existe (`canvasBuildNodes.ts`, 3 requêtes `/traefik/instances` + `/domains` + `/services`,
rafraîchi 5 min + SSE ; sondes latence/stats/flux). On **pose une couche** dessus, activable par un
**toggle « couche certs »** :

- **Badge par nœud domaine** : `CertStateBadge` **existe déjà** → trivial.
- **Marqueur de localisation de clé** : sur **CD** si central, **sur le consommateur** si isolé ; en
  isolé la ligne CD→consommateur **ne porte aucune clé** (brokerage + cert public seulement).
  `tlsTermination` + `dispatcherCustody` **sont déjà dans `/domains`** mais **pas encore propagés**
  aux blocs domaine du canvas → à propager.
- **Chemin d'émission surligné à la sélection** : origine **cd-certs** → **brokeur DNS-01** ou
  **HTTP-01** → **nœud qui termine** (cadenas). Exige une **route cœur** pour les lignes
  `IssuedCertificate` et une **route `ee`** pour l'état HA.
- **Nouveaux types de nœud** : **cert-manager** (cœur), et plus tard **agent/backend** (`ee`) — il
  n'en existe pas aujourd'hui.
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
