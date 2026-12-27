# Refonte de MTM : plan d'exécution

Ce document suffit pour exécuter la refonte sans autre contexte. Deux maquettes de référence, avec des données fictives : `docs/refonte/maquette.jpg` pour le téléphone (accueil clair et sombre, Plan) et `docs/refonte/maquette-ordinateur.jpg` pour l'ordinateur (accueil). Leurs sources `.html`, dans le même dossier, s'affichent avec la bonne police une fois l'étape 1 faite.

## 1. But

MTM sert à une personne qui débute : deux comptes courants, un livret, aucun placement. Aujourd'hui l'application lui montre cinq onglets et beaucoup d'informations qui ne la concernent pas encore. Après la refonte :

- chaque écran répond à une seule question ;
- ce qui ne sert pas encore n'apparaît pas (placements, court terme, opérations) ;
- les informations techniques disparaissent (« Cet appareil ») ;
- l'identité visuelle change entièrement : palette, police, formes.

## 2. Ce qui ne change pas

- `packages/core` : aucun calcul ne change. Seuls des libellés peuvent bouger (voir 6).
- `apps/worker` : aucune route d'API ne change. Deux retouches seulement : l'adresse de retour des banques et une phrase de la consigne de l'assistant (voir étape 2).
- Le fonctionnement hors connexion, la synchronisation, la politique de sécurité (`apps/web/public/_headers` : tout est servi par le site, aucune ressource externe, aucune donnée intégrée).
- Aucune nouvelle dépendance, sauf le paquet de la police.
- Aucune nouvelle fonction. Les cours des titres restent hors périmètre.

## 3. Nouvelle organisation

Quatre onglets, dans cet ordre, en bas sur téléphone et dans la colonne de gauche sur ordinateur. Le bouton flottant « Assistant » disparaît : il recouvrait le contenu.

| Onglet | Adresse | Question à laquelle il répond |
| --- | --- | --- |
| Accueil | `/` | Où j'en suis, et que faire maintenant ? |
| Comptes | `/comptes` | Combien j'ai, et où ? |
| Plan | `/plan` | Quel est mon chemin, étape par étape ? |
| Assistant | `/assistant` | Je ne comprends pas quelque chose. |

Un écran secondaire, sans onglet : **Historique** (`/historique`), ouvert depuis Comptes, avec un lien de retour vers Comptes.

Anciennes adresses, à rediriger côté navigateur avec `history.replaceState` (l'application installée ou un favori peut encore les ouvrir) : `/portefeuille` vers `/comptes` en gardant les paramètres, `/journal` vers `/historique`, `/indicateurs` vers `/`.

### Où va chaque chose

| Aujourd'hui | Après |
| --- | --- |
| Aujourd'hui : lien « prochaine étape » | Accueil, bloc principal |
| Aujourd'hui : trois cartes de poches à motif | Supprimées. Deux lignes sur l'accueil (voir 4.1) |
| Aujourd'hui : « Cet appareil » | Supprimé. Seule l'installation reste, en une ligne discrète |
| Indicateurs : patrimoine, courbe, relevés | Accueil, section « Ton argent » |
| Indicateurs : « Ta sécurité » | Accueil, section « Ta sécurité », en phrases |
| Indicateurs : « Où est ton argent » (barres par compte) | Supprimé : la liste des comptes donne déjà les montants |
| Indicateurs : « Tes placements » | Comptes, sous les comptes de placement, seulement s'il y en a |
| Portefeuille | Comptes |
| Journal | Historique, écran secondaire |
| Plan : comparatif des plateformes | Dans l'étape « Ouvre un PEA », replié |
| Plan : lexique | En bas du Plan, replié dans un seul bloc |

## 4. Écran par écran

Règle commune : une section sans contenu utile n'est pas affichée, plutôt qu'affichée vide. Les avertissements de synchronisation (`SyncNotice`) restent tels quels : ils n'apparaissent qu'en cas de problème.

### 4.1 Accueil

Titre de page « Accueil » présent pour les lecteurs d'écran, masqué à l'œil (`.visually-hidden`). De haut en bas :

1. **Bloc « prochaine étape »**, seul aplat jaune de l'écran.
   - Le sentier : un point par étape du plan (`view.plan.steps`), plein pour « fait », gros anneau pour « maintenant », vide pour le reste. Libellé accessible « Étape 2 sur 5 ».
   - Le titre de l'étape : exactement `stepTitle(view, id)`, le même texte que dans le Plan.
   - Une phrase de situation. Pour la réserve : « Il te manque 300 €. » avec la jauge. Pour les autres étapes : une phrase courte tirée du Plan.
   - Bouton « Voir cette étape », qui ouvre `/plan`.
   - Sans situation renseignée : titre « Décris ta situation », phrase « MTM calcule ta réserve et l'ordre dans lequel avancer. », bouton « Décrire ma situation » qui ouvre `ProfileForm` sur place. Pas de sentier.
   - Sans aucun compte : au-dessus, titre « Commence par tes comptes », bouton « Ajouter mes comptes » vers `/comptes`.
   - Toutes les étapes faites : « Continue tes versements chaque mois ».
2. **Ton argent** : le total (`money`), la variation sur 30 jours (« +150 € en 30 jours », ou « Le suivi commence aujourd'hui » s'il n'y a qu'un relevé), la courbe `WealthChart`. Le choix de période (30 jours, 1 an, Tout) n'apparaît qu'au-delà de 31 jours d'historique, comme aujourd'hui. « Voir les relevés » reste sous la courbe, replié : c'est la version tableau du graphique.
3. **Deux lignes de répartition** : « Disponible tout de suite » (comptes de la poche `reserve`), « Placé pour longtemps » (poche `long`). Une troisième, « Court terme », seulement s'il existe un compte de cette poche. Chaque ligne absente de montant n'est pas affichée ; s'il n'en reste qu'une, on n'en affiche aucune.
4. **Ta sécurité**, seulement si les dépenses sont renseignées : « Tes comptes couvrent 4,9 mois de dépenses. Ton plan vise 3 mois sur livrets. » Puis, seulement si de l'argent dort : « 1 670 € dorment sur tes comptes courants. Sur un Livret A, ils rapporteraient environ 30 € par an. » Reprendre la logique et les cas de `Reserve` dans `Indicators.tsx` (taux périmé, Livret A plein).
5. **Installer MTM** : une ligne en bas, seulement si l'application n'est pas installée (`useInstall`), avec un bouton « Plus tard » qui la masque pour de bon (`localStorage`). Sur iPhone, la phrase actuelle sur Safari.

Supprimés : compte, fin de session, état de la base, dernière synchronisation. `useSession` n'est plus utile à l'affichage : le retirer s'il ne sert plus à rien d'autre.

### 4.2 Comptes

1. Le total, puis « Ajouter un compte ».
2. **Disponible tout de suite** : une ligne par compte de réserve. Nom, type (`envelope`), solde, date du solde en petit. Le nom ouvre la fiche de modification. « Mettre à jour le solde » n'apparaît que pour un compte tenu à la main, c'est-à-dire dont le dernier solde ne vient pas de la banque (`deviceId !== BANK_DEVICE`).
3. **Placé pour longtemps**, puis **Court terme** : seulement s'il existe des comptes dans la poche. Positions comme aujourd'hui, avec en dessous les trois chiffres de « Tes placements » (investi, gains et dividendes, frais) et le bouton « Ajouter une opération ».
4. **Banques connectées** : le bloc `Banks` actuel, resserré. Les erreurs de connexion restent visibles.
5. En bas : lien « Voir l'historique des opérations », seulement s'il existe un compte de placement ou une opération autre qu'un solde ; puis « Comptes qui ne sont plus suivis », replié.

État vide inchangé sur le fond : « Commence par ton livret et ton compte courant ».

### 4.3 Historique

Le Journal actuel, renommé, avec en haut un lien « Retour aux comptes ». Mêmes actions : ajouter une opération, importer un CSV, exporter, annuler une opération.

### 4.4 Plan

1. La phrase de synthèse et « Modifier ma situation ».
2. Le sentier vertical. L'étape « maintenant » est dépliée. Les autres sont repliées sur leur titre et leur état, et se déplient au toucher (`<details>` par étape, `open` sur l'étape en cours). Trait plein jusqu'à l'étape en cours, pointillé ensuite.
3. Le comparatif `Platforms` n'apparaît que dans l'étape PEA, sous un bloc replié « Comparer les plateformes ».
4. La mention « règles générales, pas un conseil personnalisé » reste, en une ligne.
5. « Les mots à connaître » : un seul bloc replié en bas, qui contient la liste actuelle.

### 4.5 Assistant

Même fonctionnement. Il devient un onglet comme les autres. Supprimer la marge haute de `.notice` (elle servait à éviter le bouton flottant) et la règle qui masquait ce bouton.

### 4.6 Sur ordinateur

Le téléphone reste la base. Trois largeurs :

| Largeur | Mise en page |
| --- | --- |
| Moins de 48rem | Onglets en bas, une colonne |
| De 48rem à 70rem | Navigation dans une colonne à gauche de 14rem, contenu sur une colonne |
| Plus de 70rem | Navigation à gauche, contenu sur deux colonnes, largeur maximale 66rem |

Sur deux colonnes, la colonne principale porte ce qu'on lit ou ce sur quoi on agit, la colonne de droite ce qu'on consulte. Proportions d'environ 1,7 pour 1, écart de 3,5rem. Un texte courant ne dépasse jamais 44rem de large.

- **Accueil** (voir `maquette-ordinateur.jpg`) : le bloc jaune occupe toute la largeur. Chaque point du sentier porte un nom court : Dettes, LEP, Réserve, PEA, Investir, Court terme. Ces noms n'apparaissent pas sur téléphone, faute de place. Le bouton « Voir cette étape » passe à droite. En dessous, à gauche « Ton argent » avec une courbe plus haute (13rem), à droite « Ta sécurité » puis les lignes de répartition.
- **Comptes** : à gauche les comptes, groupe par groupe. À droite, le total, « Ajouter un compte », puis « Banques connectées ». Les positions d'un compte de placement s'affichent en tableau à colonnes, plus en fiches empilées.
- **Plan** : à gauche le sentier des étapes. À droite, un bloc « Ta situation » (ce qu'il reste par mois, revenus, dépenses, horizon, « Modifier ma situation »), puis « Les mots à connaître ». La colonne de droite reste visible quand on fait défiler les étapes (`position: sticky`).
- **Assistant** : à gauche la conversation et le champ de saisie. À droite, « Ce qui est envoyé à Claude », déplié en permanence, puis la mention sur les limites de Claude.
- **Historique** : une seule colonne, en tableau sur toute la largeur utile.
- **Fenêtres** (`Dialog`) : centrées, 36rem de large au plus, comme aujourd'hui.

Les états de survol n'existent que sur ordinateur : les prévoir pour les liens de navigation, les boutons et les lignes de compte cliquables, sans animation.

## 5. Identité visuelle

L'idée : MTM est un chemin balisé. La palette vient des cartes de randonnée (papier vert pâle, encre de forêt, bleu de l'eau, jaune des balises), et le seul motif est le sentier : des points reliés par un trait. Rien d'autre n'est décoratif. Aucun vocabulaire de montagne dans les textes.

### Couleurs

À déclarer dans `:root` avec `light-dark()`, comme aujourd'hui.

| Nom | Clair | Sombre | Rôle |
| --- | --- | --- | --- |
| `--carte` | `#edf1e7` | `#111915` | Fond |
| `--feuille` | `#f9fbf6` | `#1a2620` | Barre d'onglets, fenêtres, champs |
| `--encre` | `#17241c` | `#e7eee5` | Texte, boutons principaux, courbe |
| `--discret` | `#536257` | `#9db0a2` | Texte secondaire |
| `--trait` | `#c9d3c2` | `#2d3d33` | Filets, fonds de jauge |
| `--balise` | `#f4c430` | `#f4c430` | Bloc « prochaine étape », étape en cours |
| `--sur-balise` | `#17241c` | `#17241c` | Texte et bouton posés sur le jaune |
| `--eau` | `#1f6a99` | `#7fbce3` | Argent disponible, jauge de réserve |
| `--foret` | `#2e6e4e` | `#84c9a2` | Placé pour longtemps |
| `--roche` | `#8f5a2b` | `#dda777` | Court terme |
| `--alerte` | `#a9281f` | `#f28b82` | Erreurs |

Règles : un seul aplat jaune par écran, plus la petite étiquette « À faire maintenant ». Le texte n'est jamais en bleu, vert ou brun : ces couleurs sont des pastilles et des jauges. Pas de dégradé, pas d'ombre. Vérifier que chaque texte atteint un contraste de 4,5 sur son fond, dans les deux modes.

### Police

Une seule famille, **Archivo** variable, avec son axe de largeur : `@fontsource-variable/archivo`, feuille `wdth.css` (largeur 62 à 125, graisse 100 à 900). Elle remplace Bricolage Grotesque et Hanken Grotesk, à désinstaller.

| Usage | Largeur | Graisse | Taille |
| --- | --- | --- | --- |
| Texte | 100 % | 400, 650 pour l'accent | 1rem, interligne 1,5 |
| Petit texte | 100 % | 400 | 0,875rem |
| Titre de page | 75 % | 750 | 2,125rem, 2,75rem sur ordinateur |
| Titre de l'étape dans le bloc jaune | 75 % | 750 | 2,125rem, 2,75rem sur ordinateur |
| Titre de section | 80 % | 700 | 1,375rem |
| Grand montant | 75 % | 700 | 3,25rem, 3,75rem sur ordinateur |
| Marque « MTM » | 75 % | 800 | 1,25rem |

Montants en chiffres tabulaires. Pas de capitales pour les libellés. Le fichier de police s'appelle `archivo-latin-wdth-normal` : dans `apps/web/vite.config.ts`, le motif `**/*-latin-wght-*.woff2` devient `**/*-latin-wdth-*.woff2`, sinon la police manque hors connexion.

### Formes

- Blocs : rayon 1,5rem. Boutons et champs : 1,375rem, hauteur minimale 2,75rem, donc des extrémités rondes. Jauges et pastilles : rondes. Ces rayons reprennent les bouts ronds du logo choisi après la refonte (`apps/web/src/Logo.tsx`).
- Bouton principal : fond `--encre`, texte `--carte`. Bouton secondaire : contour `--trait`. Sur le jaune : fond `--sur-balise`, texte `--balise`.
- Sentier : point de 0,875rem, anneau « ici » de 1,375rem rempli de jaune, trait de 2px. Horizontal dans le bloc d'accueil, vertical dans le Plan. Nulle part ailleurs.
- Courbe : trait `--encre` de 2px, aire `--foret` à 16 %, sol `--trait`, dernier point marqué. L'infobulle au survol et au toucher est conservée.
- Contour de focus de 3px, visible sur tous les fonds, y compris sur le jaune.
- Contenu aligné à gauche. Largeurs et colonnes : voir 4.6.

### Couleur du navigateur et icônes

- `apps/web/index.html` : `theme-color` `#edf1e7` (clair) et `#111915` (sombre).
- `apps/web/vite.config.ts` : `background_color` et `theme_color` à `#edf1e7`.
- `apps/web/public/icon.svg` : à redessiner. Fond `--balise`, et le sentier en `--sur-balise` : trois points reliés, celui du milieu en anneau. Régénérer les quatre PNG (192, 512, 512 « maskable » avec marge de sécurité, 180 pour Apple). Ni `rsvg-convert` ni ImageMagick ne sont installés : rendre le SVG dans le navigateur intégré ou avec un outil lancé par `npx`, puis contrôler chaque image à l'œil.

## 6. Mots

| Avant | Après |
| --- | --- |
| Aujourd'hui | Accueil |
| Portefeuille | Comptes |
| Journal | Historique |
| Réserve (nom de poche affiché) | Disponible tout de suite |
| Long terme (nom de poche affiché) | Placé pour longtemps |

`POCKETS` dans `apps/web/src/format.ts` porte ces libellés et sert aussi dans `AccountForm.tsx` : les changer à un seul endroit. Phrases à corriger : « ajoute-le dans ton portefeuille » (`Plan.tsx`), « Le détail est dans le journal » (`Portfolio.tsx`), « Les soldes […] se lisent dans le portefeuille » et les titres d'état vide (`Journal.tsx`). Le résumé envoyé à Claude (`describeSituation`) ne change pas.

## 7. Étapes

Travailler sur une branche `feat/refonte` créée depuis `main`. Un commit par étape, sans rien pousser. La mise en ligne (fusion dans `main`) demande l'accord explicite du propriétaire, avec son compte GitHub personnel uniquement.

Pour voir l'application en local : `npm run build`, puis `CI=1 npm run dev:api` en arrière-plan, puis `http://localhost:8787`. Le Worker sert la version construite : reconstruire après chaque changement. La base locale contient des données fictives. Pour tester les états vides, lancer une seconde instance avec `--persist-to` vers un dossier temporaire où les migrations ont été appliquées, dans une fenêtre de navigation neuve.

1. **Fondations visuelles.** Police (paquets, `main.tsx`, motif du cache), variables de couleur, éléments de base (titres, boutons, champs, fenêtres, avertissements, tableaux), couleurs du navigateur. Fait quand les écrans actuels s'affichent dans la nouvelle identité sans casse.
2. **Navigation et adresses.** Quatre onglets dans `App.tsx`, redirections des anciennes adresses, icône du Plan (un fanion). Dans `apps/worker/src/index.ts`, les quatre retours `/portefeuille?banque=…` deviennent `/comptes?banque=…`, et les six attentes de `apps/worker/test/bank.test.ts` suivent. Dans `apps/worker/src/assistant.ts`, « l'écran Portefeuille pour les comptes » devient « l'écran Comptes ».
3. **Accueil.** Nouveau fichier `Home.tsx` selon 4.1 et 4.6. Supprimer `Today`, `Device` et `Pocket.tsx`.
4. **Comptes et Historique.** `Portfolio.tsx` selon 4.2 et 4.6, `Journal.tsx` selon 4.3. Renommer les fichiers si cela clarifie.
5. **Plan.** Selon 4.4 et 4.6.
6. **Assistant et nettoyage.** Selon 4.5 et 4.6. Supprimer `Indicators.tsx` une fois sa logique reprise, et toutes les règles CSS mortes (poches, appareil, répartition, bouton flottant). `style.css` rangé par écran.
7. **Icônes.**
8. **Vérification complète**, puis mise à jour du `README.md` s'il nomme des écrans.

## 8. Vérifications

- `npm run typecheck`, `npm test` (95 tests aujourd'hui, tous verts après mise à jour des six attentes), `npm run build`.
- Dans le navigateur, à 375 × 812, 900 × 800 et 1280 × 800, en clair et en sombre, pour chaque écran et pour ces états : aucun compte, comptes sans situation, situation complète, hors connexion.
- Aucun défilement horizontal, aucun texte coupé, focus clavier visible partout, console sans erreur de politique de sécurité.
- `apps/web/dist/sw.js` cite bien le fichier de police.
- Le parcours bancaire revient sur `/comptes` (test du Worker).
- Comparer l'accueil et le Plan à `docs/refonte/maquette.jpg`, et l'accueil sur ordinateur à `docs/refonte/maquette-ordinateur.jpg`.
- Sur ordinateur, aucun écran ne laisse la moitié droite vide alors qu'il a de quoi la remplir.

À la fin, dire ce qui n'a pas pu être vérifié : les écrans avec les vrais comptes demandent la connexion du propriétaire, et l'icône d'une application déjà installée ne change qu'après réinstallation.
