# Configuration DynHost avec OVH

Ce guide explique comment configurer la mise à jour automatique des enregistrements DNS (DynHost) pour les domaines hébergés chez OVH.

## Qu'est-ce que DynHost ?

DynHost permet de mettre à jour automatiquement l'adresse IP associée à un nom de domaine lorsque votre IP publique change. C'est particulièrement utile si vous :
- Avez une connexion Internet avec IP dynamique
- Hébergez des services chez vous
- Voulez que votre domaine pointe toujours vers votre IP actuelle

## Méthodes disponibles

Traefik Manager supporte deux méthodes pour mettre à jour les DNS OVH :

### 1. OVH DynHost (Classique)

Utilise le protocole DynDNS standard d'OVH avec identifiants dédiés.

**Avantages :**
- Configuration simple
- Protocole standard (compatible avec d'autres clients DynDNS)

**Inconvénients :**
- Nécessite de créer des identifiants DynHost séparés dans l'interface OVH
- Limité à un seul enregistrement par configuration

### 2. OVH API (Recommandé)

Utilise l'API REST OVH pour modifier directement les enregistrements DNS.

**Avantages :**
- Utilise les credentials OVH déjà configurés dans Traefik Manager
- Pas besoin de créer d'identifiants DynHost séparés
- Plus flexible (peut créer l'enregistrement s'il n'existe pas)

**Inconvénients :**
- Nécessite d'avoir configuré les credentials OVH API

---

## Configuration méthode 1 : OVH DynHost (Classique)

### Étape 1 : Créer un identifiant DynHost chez OVH

1. Connectez-vous à votre [espace client OVH](https://www.ovh.com/manager/)
2. Allez dans **Web Cloud** → **Noms de domaine** → Sélectionnez votre domaine
3. Cliquez sur l'onglet **DynHost**
4. Cliquez sur **Gérer les accès** puis **Créer un identifiant**
5. Remplissez les champs :
   - **Suffixe de l'identifiant** : choisissez un nom (ex: `home`)
   - **Sous-domaine** : le sous-domaine à mettre à jour (ex: `www` ou `*` pour tous)
   - **Mot de passe** : créez un mot de passe sécurisé
6. Notez l'identifiant complet (ex: `mondomaine.com-home`) et le mot de passe

### Étape 2 : Créer l'enregistrement DynHost

1. Dans l'onglet **DynHost**, cliquez sur **Ajouter un DynHost**
2. Entrez le sous-domaine souhaité (ex: `www`)
3. Entrez une IP temporaire (elle sera mise à jour automatiquement)

### Étape 3 : Configurer dans Traefik Manager

1. Allez dans **Domains** et sélectionnez votre domaine
2. Cliquez sur l'onglet **DynHost**
3. Cochez **Enable DynHost**
4. Sélectionnez le provider : **OVH DynHost (Classique)**
5. Remplissez les champs :
   - **Hostname** : le nom complet à mettre à jour (ex: `www.mondomaine.com`)
   - **Username** : l'identifiant créé (ex: `mondomaine.com-home`)
   - **Password** : le mot de passe créé
   - **Check Interval** : intervalle de vérification en secondes (minimum 60)
6. Cliquez sur **Save**

---

## Configuration méthode 2 : OVH API (Recommandé)

### Prérequis

Vous devez avoir configuré des credentials OVH API dans Traefik Manager. Si ce n'est pas fait :

1. Allez dans **OVH Credentials** dans le menu
2. Cliquez sur **Add Credential**
3. Suivez les instructions pour créer et autoriser une application OVH API

### Étape 1 : Lier les credentials au domaine

1. Allez dans **Domains** et sélectionnez votre domaine
2. Dans l'onglet **General**, section **OVH Integration**
3. Sélectionnez vos credentials OVH dans le dropdown
4. Cliquez sur **Save**

### Étape 2 : Configurer DynHost

1. Cliquez sur l'onglet **DynHost**
2. Cochez **Enable DynHost**
3. Sélectionnez le provider : **OVH API (Canada/Europe)**
4. Remplissez les champs :
   - **Hostname** : le nom complet à mettre à jour (ex: `www.mondomaine.com`)
   - **Check Interval** : intervalle de vérification en secondes (minimum 60)
5. Cliquez sur **Save**

> **Note** : Pas besoin de username/password avec cette méthode - l'authentification utilise les credentials OVH liés au domaine.

---

## Vérification et test

### Vérifier la configuration

Dans l'onglet DynHost, vous pouvez voir :
- **Current Public IP** : votre IP publique actuelle
- **Last Recorded IP** : la dernière IP enregistrée dans le DNS
- **Last Update** : date de la dernière mise à jour
- **Last Error** : erreur éventuelle

### Forcer une mise à jour

Cliquez sur le bouton **Test Update** pour forcer une mise à jour immédiate, même si l'IP n'a pas changé. Utile pour vérifier que la configuration fonctionne.

---

## Dépannage

### Erreur "username and password are required"

- **OVH DynHost** : Assurez-vous d'avoir entré les identifiants
- **OVH API** : Vérifiez que des credentials OVH sont liés au domaine (onglet General)

### Erreur "Domain must have OVH credentials linked"

Vous utilisez OVH API mais le domaine n'a pas de credentials OVH liés. Allez dans l'onglet General pour les configurer.

### Erreur "OVH DynHost error: badauth"

Les identifiants DynHost sont incorrects. Vérifiez :
- Le format de l'username (généralement `domaine.com-suffixe`)
- Le mot de passe
- Que l'enregistrement DynHost existe bien chez OVH

### Erreur "OVH DynHost error: nohost"

L'enregistrement DynHost n'existe pas chez OVH. Créez-le dans votre espace client OVH.

### Erreur "OVH API error: ..."

Problème avec l'API OVH. Vérifiez :
- Les credentials OVH sont valides et non expirés
- L'application OVH a les droits sur `/domain/zone/*`
- Le nom de domaine dans les credentials correspond

### L'IP ne se met pas à jour

1. Vérifiez que DynHost est activé (checkbox cochée)
2. Vérifiez l'intervalle de vérification (par défaut 300 secondes)
3. Regardez le champ "Last Error" pour une erreur éventuelle
4. Utilisez "Test Update" pour forcer une mise à jour

---

## Providers supportés

| Provider | Description | Authentification |
|----------|-------------|------------------|
| OVH DynHost | Protocole DynDNS classique OVH | Username + Password |
| OVH API | API REST OVH | Credentials OVH (liés au domaine) |
| No-IP | Service No-IP.com | Username + Password |
| DynDNS | Protocole DynDNS standard | Username + Password |
| Cloudflare | API Cloudflare | Zone ID + API Token |

---

## Fonctionnement interne

1. Le système vérifie périodiquement votre IP publique (via ipify.org, ifconfig.me, etc.)
2. Si l'IP a changé depuis la dernière vérification :
   - **OVH DynHost** : Envoie une requête HTTP au serveur DynHost d'OVH
   - **OVH API** : Appelle l'API OVH pour modifier l'enregistrement A, puis rafraîchit la zone
3. La nouvelle IP et la date sont enregistrées dans la base de données
4. En cas d'erreur, elle est loggée et visible dans l'interface

### Intervalle recommandé

- **Minimum** : 60 secondes (pour éviter le rate limiting)
- **Recommandé** : 300 secondes (5 minutes) pour un usage normal
- **Maximum pratique** : 3600 secondes (1 heure) si votre IP change rarement
