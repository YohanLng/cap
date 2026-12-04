# Cap — tableau de bord personnel

Cap réunit, dans un site statique léger (PC Windows et iPhone) :

- **Aujourd'hui** : prochain rendez-vous, programme du jour, paiements à venir, reste à vivre estimé, actions Gmail en attente ;
- **Budget** : revenus, dépenses, abonnements et opérations récurrentes, vue mensuelle avec la formule du reste à vivre, objectifs d'épargne, deux graphiques avec tableau ;
- **Agenda** : vues jour / semaine / mois, saisie rapide en français, synchronisation bidirectionnelle avec Google Agenda ;
- **Mails** : bilan Gmail produit par *votre* Claude (à la demande ou chaque jour à 18 h), importé ici, suggestions à valider ;
- **Coffre** : lecture seule d'une base KeePass `.kdbx`, déchiffrée en mémoire, dans une page isolée ;
- **Paramètres** : où vivent vos données, sauvegarde / restauration, Google, thème.

Architecture : React 19, TypeScript, Vite 7, IndexedDB (bibliothèque `idb`). Aucun serveur d'application, aucune API payante. Le code publié ne contient que des ressources publiques et des données fictives.

## Lancer en local

Prérequis : Node.js 22.

```bash
npm install
```

```bash
npm run dev
```

Ouvrez http://localhost:5173/. Au premier lancement, « Explorer avec des exemples » charge des données fictives (supprimables dans Paramètres).

Autres commandes :

| Commande | Rôle |
| --- | --- |
| `npm run typecheck` | Vérification TypeScript |
| `npm test` | Tests unitaires (Vitest : fuseau horaire, budget, récurrences, synchro Google simulée, import Gmail, sauvegarde, coffre) |
| `npm run build` | Build de production dans `dist/` (chemin de base `/`) |
| `npm run build:pages` | Build avec le chemin `/cap/`, comme sur GitHub Pages |
| `npm run test:e2e` | Après `build:pages` : vérifications Playwright du build servi comme GitHub Pages (captures dans `e2e/out/`) |
| `E2E_URL=https://<compte>.github.io/<dépôt>/ npm run test:e2e` | Mêmes vérifications sur le site publié |
| `npm run demo-vault` | Régénère le coffre KeePass fictif `tests/fixtures/coffre-demo.kdbx` |

## Où sont vos données

Tout est enregistré **dans le navigateur de l'appareil** (IndexedDB), par profil de navigateur : le budget et les bilans Gmail du PC ne sont pas visibles sur l'iPhone, et inversement. Rien n'est envoyé à un serveur, en dehors des appels à Google Agenda que vous autorisez.

- **Google Agenda** est la seule donnée synchronisée entre appareils (via Google).
- **Transférer le reste** : Paramètres → « Télécharger une sauvegarde » (fichier JSON, en clair : rangez-le en lieu sûr), puis sur l'autre appareil Paramètres → « Restaurer… ». La restauration remplace les données de l'appareil cible. La sauvegarde ne contient ni le coffre, ni mot de passe, ni jeton Google.
- **iPhone / Safari** : Safari peut effacer les données d'un site non ouvert pendant 7 jours. Ajoutez Cap à l'écran d'accueil (Partager → « Sur l'écran d'accueil ») et faites des sauvegardes régulières.

## Publier sur GitHub Pages

Adresse cible : **`https://<compte>.github.io/<dépôt>/`** (par exemple `https://<compte>.github.io/cap/` si le dépôt s'appelle `cap`). Rien n'a été publié pour l'instant.

1. Créez un dépôt **vide** sur GitHub (public, ou privé si votre offre permet Pages sur un dépôt privé), par exemple `cap`.
2. Dans ce dossier :

   ```bash
   git remote add origin https://github.com/<compte>/cap.git
   ```

   ```bash
   git push -u origin main
   ```

3. Sur GitHub : **Settings → Pages → Build and deployment → Source : « GitHub Actions »**.
4. L'onglet **Actions** lance « Vérifier et publier sur GitHub Pages » (types, tests, build, déploiement). À la fin, le site est à `https://<compte>.github.io/cap/`.

Le workflow (`.github/workflows/deploy.yml`) calcule le chemin de base à partir du nom du dépôt (`/<dépôt>/`, ou `/` pour un dépôt `<compte>.github.io`). Les liens profonds (`/cap/budget`, `/cap/agenda?vue=semaine`…) fonctionnent après rechargement grâce à `404.html`, copie de l'application.

## Configurer Google Agenda

Le dashboard utilise **sa propre** autorisation Google (Google Identity Services, flux « jeton » pour site statique), distincte de celle donnée à Claude. Aucun secret OAuth n'est utilisé ni nécessaire ; le jeton d'accès reste en mémoire (il expire après environ une heure : le site redemande la connexion quand il le faut).

1. https://console.cloud.google.com/ → créez un projet (ex. « Cap »).
2. **API et services → Bibliothèque** : activez **Google Calendar API**.
3. **Écran de consentement OAuth** (Google Auth Platform) : type « Externe », renseignez le nom et votre e-mail ; dans **Audience**, ajoutez-vous comme **utilisateur test** (l'application peut rester en mode « Test »).
4. **Accès aux données** : ajoutez les champs d'application
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly` (liste des agendas)
   - `https://www.googleapis.com/auth/calendar.events` (lire et écrire les événements)
   - `https://www.googleapis.com/auth/gmail.readonly` (lecture seule : sert uniquement à importer les brouillons « [Cap] bilan » déposés par Claude ; Google le classe « restreint », ce qui ne pose pas de problème en mode Test pour vos propres comptes)
5. **Identifiants → Créer → ID client OAuth → Application Web**. Dans **Origines JavaScript autorisées**, ajoutez :
   - `https://<compte>.github.io` (sans le nom du dépôt ni barre finale)
   - `http://localhost:5173` (développement)
   - `http://localhost:4173` (aperçu `npm run preview`, facultatif)

   Aucune URI de redirection n'est nécessaire.
6. Copiez l'**ID client** (`….apps.googleusercontent.com`) dans **Paramètres → Google Agenda** sur chaque appareil, puis « Se connecter ». Option : définissez une *variable* de dépôt GitHub `VITE_GOOGLE_CLIENT_ID` (Settings → Secrets and variables → Actions → Variables) pour l'intégrer au build ; l'ID client est public, ce n'est pas un secret.
7. Dans Agenda → statut de synchro, choisissez les agendas affichés et l'agenda d'écriture.

Fonctionnement : les modifications locales sont mises en file d'attente (y compris hors connexion) puis rejouées à la reconnexion, sans doublon (identifiant d'événement choisi par le site, adoption en cas de conflit 409). Si l'événement a changé des deux côtés, un conflit est présenté : « Garder ma version » ou « Garder la version Google ». Les doublons probables sont signalés. La synchro reprend toutes les 5 minutes et au retour sur l'onglet.

## Bilan Gmail de 18 h

C'est votre Claude, connecté à Gmail, qui analyse les mails et produit un rapport JSON (format : [`docs/bilan-gmail-format.md`](docs/bilan-gmail-format.md)). Le site, lui, ne lit **que les brouillons** dont l'objet commence par « [Cap] bilan », en lecture seule, pour importer ce rapport ; il n'analyse aucun mail et n'écrit rien dans Gmail.

**À la demande** : Mails → « Copier le prompt du bilan » → collez-le dans Claude (avec le connecteur Gmail) → copiez le JSON obtenu → Mails → « Coller le rapport » → vérifiez l'aperçu → « Enregistrer dans l'historique ».

**Chaque jour à 18 h (automatique)** :

1. Mails → « Copier le prompt du bilan » → onglet **Programmé 18 h** → copier.
2. Dans Claude, créez une **tâche programmée** quotidienne peu après 18 h (ex. 18 h 07), fuseau Europe/Paris, avec le connecteur Gmail, et collez ce prompt comme instruction.
3. Chaque soir, Claude dépose le rapport dans un **brouillon Gmail** adressé à vous-même, objet « [Cap] bilan <fin de période> », et supprime ses propres brouillons « [Cap] bilan » de plus de 7 jours. Il n'envoie rien.
4. Quand Google est connecté, Cap lit ces brouillons (8 derniers jours) à chaque synchronisation et importe les nouveaux rapports, sans doublon. L'écran Mails affiche l'état du dernier passage.
5. Si vous changez la liste des expéditeurs publicitaires approuvés, recopiez le prompt dans la tâche.

S'il manque le bilan de 18 h, l'écran Mails (et Aujourd'hui) le signale et prépare un **prompt de rattrapage** qui couvre la période depuis le dernier bilan complet.

Garanties :

- Réimporter un rapport ne crée pas de doublon et ne rejoue pas les actions déjà validées.
- Chaque suggestion (rendez-vous, dépense) montre son mail source et ses champs ; vous corrigez, validez ou ignorez. L'action appliquée est tracée.
- Rapprochement budget : une **facture** devient une échéance ; un **reçu** se rattache à l'abonnement sans changer son statut ; seule une **confirmation de paiement** peut proposer « payé » ; les cas ambigus sont affichés.
- Les mails et les rapports sont des données **non fiables** : affichés comme texte, liens limités à `https://mail.google.com/`, et aucune instruction contenue dans un mail ne déclenche d'action.
- Publicités : seuls les expéditeurs que vous approuvez peuvent être mis à la **corbeille** par Claude, si le connecteur expose cette action et en confirme la réussite. Les autres sont listées pour traitement dans Gmail. Jamais de suppression définitive ; la corbeille Gmail (30 jours) est accessible depuis l'onglet Publicités.

## Coffre KeePass

Page séparée (`/<dépôt>/coffre/`) :

- ne charge **aucun script tiers** (pas de Google Identity Services) ni télémétrie ; une politique de sécurité (CSP `connect-src 'none'`) interdit tout envoi réseau depuis la page ;
- lit le fichier `.kdbx` choisi localement ; la base déchiffrée reste **uniquement en mémoire** ; ni le fichier, ni le mot de passe maître, ni les entrées ne sont écrits dans IndexedDB, le stockage local, les journaux ou les sauvegardes ;
- **lecture seule** : recherche par titre, identifiant, site ou dossier ; « Copier l'identifiant » / « Copier le mot de passe » uniquement sur clic, avec confirmation ou message d'erreur si le navigateur refuse le presse-papiers ;
- verrouillage manuel, automatique après inactivité (1 à 15 min, 5 par défaut) et si l'onglet reste masqué plus d'une minute ;
- le presse-papiers est remplacé 30 s après la copie d'un mot de passe (si le navigateur l'autorise).

Bibliothèque : `kdbxweb` 2.1.1 (celle de KeeWeb) + `hash-wasm` pour Argon2.

| Pris en charge | Non pris en charge |
| --- | --- |
| KDBX 3.1, 4.0, 4.1 | KeePass 1.x (`.kdb`) |
| AES-256, ChaCha20 | Twofish (greffon) |
| AES-KDF, Argon2d, Argon2id | Compte utilisateur Windows |
| Mot de passe et/ou fichier clé | YubiKey / challenge-réponse |

En cas d'incompatibilité, la page indique la limite précise et propose d'ouvrir la base dans KeePass (KeePassXC sur PC, KeePassium ou Strongbox sur iPhone). Argon2 demande WebAssembly (Safari iOS 15+, Edge/Chrome récents).

**Limites du presse-papiers** : une valeur copiée peut être conservée hors de la page — historique Windows (Win + V) et presse-papiers cloud, presse-papiers universel iPhone ↔ Mac, gestionnaires tiers. Désactivez-les si nécessaire ; le site ne peut pas vider ces historiques.

**Base de test fictive** : `tests/fixtures/coffre-demo.kdbx`, mot de passe `demo-cap-2026` (7 comptes inventés).

## Vérifications effectuées

- `npm test` : 43 tests unitaires (fuseau Europe/Paris et changement d'heure, montants en centimes, récurrences sans doublon, synchro Google simulée — rejeu de la file à la reconnexion sans doublon, conflits —, réimport d'un bilan sans doublon ni rejeu, rapprochement reçu/facture/paiement, sauvegarde/restauration, ouverture du coffre fictif).
- `npm run test:e2e` (Chromium, build servi sous `/cap/` comme GitHub Pages) : liens directs et rechargement de chaque écran ; ajout d'une dépense, modification d'un rendez-vous, validation d'une suggestion Gmail (avec heure manquante à compléter) ; sur PC 1440 px et iPhone 14 **simulé**, thèmes clair et sombre ; débordement horizontal, cibles tactiles, focus clavier visible, mouvement réduit ; sauvegarde puis restauration dans un autre profil ; coffre : mauvais mot de passe, ouverture, recherche, copie identifiant/mot de passe, verrouillage manuel et automatique, **aucune requête hors du site ni aucun envoi** (seul le module `kdbx` est chargé, depuis le site), rien dans IndexedDB/localStorage.
- Non vérifié ici : appareil iPhone réel (Safari iOS), Windows réel, connexion Google réelle, tâche Cowork réelle.

Captures de l'écran Aujourd'hui (données fictives) : dossier `captures/`.

## Structure

```
src/app        coquille, routeur (chemin de base), état global
src/screens    Aujourd'hui, Budget, Agenda, Mails, Paramètres
src/budget     calculs, récurrences, rapprochement, graphiques, formulaires
src/agenda     récurrence, saisie rapide, API Google, synchro, autorisation
src/mails      format du bilan, prompt, import
src/vault      page isolée du coffre (kdbx.ts chargé à la demande)
src/lib        fuseau Europe/Paris, formats FR, IndexedDB, sauvegarde, exemples
src/styles     jetons de design (clair/sombre), composants, écrans
tests          tests unitaires ; e2e : vérifications Playwright
```
