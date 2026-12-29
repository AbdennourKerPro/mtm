# MTM qui veille : diagnostic et plan d'exécution

Ce document suffit pour exécuter le chantier sans autre contexte. Maquette de référence, avec des données inventées : `maquette.jpg` (téléphone : notifications, puis nouvel accueil), sa source `accueil.html`, et `maquette.css` qui contient les styles des nouveaux blocs, à reprendre dans `apps/web/src/style.css`.

Diagnostic fait le 29 décembre 2026, sur le code de `main` (`5c3175b`), la base de production (sans lire aucun montant) et les journaux du Worker.

## 1. Diagnostic

### Ce qui marche

| Sujet | Constat |
| --- | --- |
| Production | Aucune erreur dans les journaux du Worker sur 7 jours, passages planifiés compris. |
| Conseils de Claude | 5 demandes sur 5 réussies du premier coup (repères, conseils, comparatifs). Environ 1,70 $ le premier soir. |
| Taux officiels | Relevés chaque nuit à la Banque de France et à la BCE. |
| Qualité | 162 tests, vérifiés à chaque publication. Garde-fous solides : aucun titre recommandé, sources vérifiées, montants insérés par le code. |
| Confidentialité | Seuls des totaux arrondis partent chez Anthropic. Le texte exact est affiché dans l'application. |

### Ce qui manque pour en faire un vrai assistant

1. **MTM ne parle que quand on l'ouvre.** Aucune notification. Les soldes ne sont relus qu'à l'ouverture de l'application (`POST /api/bank/refresh`, appelé par l'appareil) : en production, dernier relevé le 27 décembre, rien depuis. La courbe « Ton argent » ne bouge donc que les jours d'ouverture.
2. **MTM ne voit que des soldes.** L'accord bancaire exclut les mouvements (`transactions: false` dans `apps/worker/src/bank.ts`). Conséquences : revenus et dépenses sont déclarés à la main et jamais contrôlés ; MTM ne sait pas quand la paie arrive ; « C'est fait » est une case cochée à la main, que MTM ne peut pas vérifier.
3. **Le patrimoine est incomplet.**
   - Revolut a transmis deux comptes en devises (livre turque, dirham) que MTM écarte (`skipped: ["TRY","AED"]`).
   - LCL n'a transmis que le compte courant et une carte : le Livret A est saisi à la main et ne se met pas à jour.
   - Les titres sont comptés au prix d'achat, jamais à leur valeur du jour.
4. **Aucune vue vers l'avant.** Le plan dit quoi faire cette semaine, pas où il mène dans 1, 5 ou 10 ans, ni quelles dates comptent (réserve complète, 5 ans du PEA, plafonds).
5. **Rien ne garde la trace du chemin parcouru.** L'accueil est le même toute la semaine. Les étapes franchies, les taux qui changent, les ordres fictifs exécutés ne laissent aucune trace datée.
6. **Fragilités.**
   - Les accords LCL et Revolut expirent le 24 juin 2027. Rien ne prévient avant.
   - Les cours de Bourse n'ont jamais été lus en production (table `prices` vide : la simulation n'est pas encore ouverte). La clé EODHD n'est donc pas éprouvée.
   - Une lecture faite quand la personne est devant l'écran n'envoie aucun en-tête « utilisateur présent » : la banque peut la compter dans son quota de lectures automatiques.

### Banques : ce qui a été vérifié

| Question | Réponse | Source |
| --- | --- | --- |
| Boursorama est-elle disponible ? | Oui : « Boursorama Banque », lecture de comptes, en production. | [Liste d'Enable Banking](https://enablebanking.com/open-banking-apis), filtre France |
| Peut-on lire les soldes sans que l'application soit ouverte ? | Oui, sans en-tête « utilisateur présent ». Beaucoup de banques limitent à 4 lectures par jour. Après un refus (429), attendre 6 heures. | [FAQ Enable Banking](https://enablebanking.com/docs/faq) |
| Pourquoi un compte peut-il manquer ? | En mode restreint, seuls les comptes reliés à l'application dans l'espace Enable Banking sont transmis. | Même FAQ |
| Jusqu'où remontent les mouvements ? | En général 90 jours. Plus loin seulement dans l'heure qui suit l'accord. | Même FAQ |
| Combien de temps dure un accord ? | 180 jours pour la plupart des banques. Il peut aussi tomber avant (`EXPIRED_SESSION`). | Même FAQ |

Non vérifié, à constater le jour venu : quels comptes Boursorama transmet (un livret peut manquer, comme chez LCL). Un PEA ou un compte-titres ne passe pas par ces accès, qui couvrent les comptes de paiement.

## 2. Ce qui rendra MTM unique

**MTM te prévient le jour où un geste est utile, tu le fais dans ta banque, MTM vérifie lui-même que c'est fait, et ton carnet de route en garde la trace.**

Les applications de budget montrent le passé. Les banques vendent leurs produits. Les robots de placement déplacent l'argent à ta place. MTM fait autre chose : il tient le plan d'une personne qui débute, la prévient au bon moment, et constate le résultat sur ses comptes, sans jamais toucher à son argent.

Le motif visuel reste le sentier. Il gagne une deuxième forme, verticale : le **carnet de route**, où chaque fait daté est un point du sentier (point plein : vérifié par MTM ; point jaune : à faire).

## 3. Principes

| Règle | Détail |
| --- | --- |
| MTM ne déplace jamais d'argent | Ni virement, ni ordre de Bourse. On ne demande jamais à Enable Banking le droit de payer. |
| Le code décide, Claude rédige | Tout signal et toute notification sont calculés et rédigés par le code (`packages/core`), donc testés et gratuits. Claude n'écrit que les conseils de la semaine et le bilan du mois. |
| Limites des conseils inchangées | Aucun titre, fonds, courtier ou banque recommandé. Aucune prévision. Voir `COMMON` dans `apps/worker/src/writers.ts`. |
| Le détail des mouvements ne quitte pas MTM | Libellés et contreparties restent dans la base. Anthropic ne reçoit que des totaux mensuels arrondis, affichés dans « Voir ce qui a été envoyé ». Toute donnée ajoutée à `describeSituation` est d'abord annoncée à l'écran. |
| Notifications sobres | Une par jour au plus, sauf urgence (accord expiré). Rien entre 21 h et 8 h, heure de Paris. Aucun montant sur l'écran verrouillé, sauf réglage contraire. Chaque type se coupe séparément. |
| Tout reste facultatif | Sans notification acceptée, le carnet reste lisible dans l'application. Sans accord sur les mouvements, MTM continue avec les soldes. |
| Une projection n'est pas une promesse | Des hypothèses nommées, une fourchette, jamais un chiffre seul. |

## 4. Lots, dans l'ordre

Chaque lot se publie seul. Un lot = une branche, un commit par étape, les vérifications de la section 8, puis l'accord de la personne avant de pousser sur `main`.

| Lot | Contenu | Action de la personne |
| --- | --- | --- |
| 1 | MTM veille tout seul : soldes en arrière-plan, signaux, notifications, carnet de route, santé des banques | Accepter les notifications sur le Pixel |
| 2 | Comptes complets : devises, comptes saisis à la main, Boursorama | Relier les comptes Boursorama chez Enable Banking |
| 3 | Mouvements : jour de paie, gestes vérifiés, budget observé, bilan du mois | Reconnecter chaque banque pour donner le nouvel accord |
| 4 | Se projeter : fourchettes, dates qui comptent, répartition | Aucune |
| 5 | Court terme vivant : signaux de la simulation, premier passage réel des cours | Ouvrir la simulation |
| 6 | Placements réels : valeur du jour, import du PEA | Fournir un export de son PEA, le jour où il existe |
| 7 | Finitions : animation d'étape franchie, montants masqués, raccourcis | Aucune |

## 5. Lot 1 : MTM veille tout seul

### 5.1 Soldes relevés en arrière-plan

- `tick` (`apps/worker/src/schedule.ts`) appelle `refresh` (`apps/worker/src/bank.ts`) sans en-tête, au plus une fois toutes les 8 heures par connexion : 3 lectures par jour, une de marge sous la limite de 4.
- `refresh` reçoit un mode : `présent` (appel de l'appareil, intervalle de 6 heures inchangé) ou `arrière-plan` (8 heures). Les deux partagent `attempted_at`.
- En mode `présent`, envoyer tous les en-têtes « utilisateur présent » disponibles, même quand la banque n'en exige aucun (recommandation de la FAQ). Lire la référence de l'API pour leurs noms exacts avant de coder. Règle de la FAQ : tous les en-têtes exigés, ou aucun.
- Erreur `limite` (429) : prochaine tentative 6 heures plus tard, pas avant.
- Tests : deux passages rapprochés ne font qu'une lecture ; une lecture de l'appareil repousse celle de l'arrière-plan ; un 429 n'est pas retenté avant 6 heures.

### 5.2 Signaux

Un signal est un fait daté que MTM a constaté. Nouveau fichier `packages/core/src/watch.ts` :

```ts
export type Urgency = "info" | "action" | "urgent";
export interface Signal {
  /** Stable : le même fait donne toujours la même clé, donc un seul signal. */
  key: string;
  kind: SignalKind;
  /** Jour du fait, AAAA-MM-JJ. */
  day: string;
  urgency: Urgency;
  /** Constaté sur les comptes, pas déclaré. */
  verified: boolean;
  /** Données du gabarit : montants, noms, dates. Jamais de texte libre. */
  data: Record<string, string | number>;
}
export function watch(state: Watched, today: string): Signal[];
export function renderSignal(s: Signal, options: { amounts: boolean }): { title: string; text: string; link: string };
```

- `watch` est une fonction pure : elle lit l'état du moment et renvoie tous les signaux vrais. Le serveur les insère avec `INSERT OR IGNORE` sur la clé : un passage manqué ne perd rien, un passage répété ne duplique rien.
- `renderSignal` produit le texte, sur le serveur (notification, sans montant) comme sur l'appareil (carnet, avec montants). Mêmes règles d'écriture que le reste : tutoiement, phrases courtes, apostrophes typographiques.
- **Amorçage** : au tout premier passage, les signaux déjà vrais sont enregistrés comme déjà envoyés. La personne ne reçoit pas dix notifications d'un coup.

Signaux du lot 1 :

| Type | Clé | Urgence | Quand |
| --- | --- | --- | --- |
| `etape` | `etape:<id>` | info | Une étape du plan passe à « fait » |
| `reserve` | `reserve:<25\|50\|75\|100>` | info | La réserve franchit un palier |
| `taux` | `taux:<fait>:<jour>` | info | Un taux officiel change (`recentChanges`) |
| `dort` | `dort:<mois>` | action | Plus de 500 € dorment sur les comptes courants (`idleCash`), une fois par mois |
| `conseils` | `conseils:<semaine>` | info | Les conseils de la semaine sont prêts |
| `accord` | `accord:<banque>:<échéance>:<14\|3\|0>` | action, puis urgent à 0 | L'accord d'une banque expire dans 14 jours, 3 jours, ou a expiré |
| `muette` | `muette:<banque>:<jour>` | action | Aucune lecture réussie depuis 48 heures |
| `pointage` | `pointage:<compte>:<mois>` | action | Un compte saisi à la main n'a pas bougé depuis 35 jours |
| `lecon` | `lecon:<semaine>` | info | Aucune leçon ouverte depuis 7 jours, au niveau « Bases ». S'arrête après 3 rappels ignorés |

Stockage, migration `migrations/0005_veille.sql` :

```sql
CREATE TABLE signals (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  day TEXT NOT NULL,
  urgency TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL CHECK (json_valid(data)),
  created_at TEXT NOT NULL,
  pushed_at TEXT,
  read_at TEXT
);
CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);
```

- `AdviceBundle` (`packages/core/src/advice.ts`) gagne `signals` : les 60 derniers jours. L'appareil les reçoit avec `GET /api/advice` et les garde hors connexion, comme le reste.
- `POST /api/signals/read` marque les signaux lus.

### 5.3 Notifications

Web Push standard, sans service payant. Chrome sur Android le prend en charge pour une application installée.

- **Clés** : le Worker crée sa paire de clés VAPID au premier besoin et la garde dans la table `advice` (clé `vapid`), comme les autres contenus du serveur. Aucune route ne renvoie la clé privée. Aucune clé à créer ni à coller par la personne.
- **Envoi**, nouveau fichier `apps/worker/src/push.ts` : jeton VAPID signé avec `jose` (déjà installé), `sub` = `https://mtm.abdennour.tech` (jamais l'e-mail de la personne) ; contenu chiffré selon la RFC 8291 (`aes128gcm`) avec WebCrypto. Une réponse 404 ou 410 supprime l'abonnement.
- **Contenu** : titre et texte de `renderSignal(s, { amounts: false })`, plus le lien à ouvrir. Le contenu est chiffré de bout en bout : le service de notification de Google ne le lit pas.
- **Tri**, dans `tick` : signaux non envoyés, hors heures calmes. Un seul par jour, le plus urgent, les autres attendent dans le carnet. Si plusieurs attendent, le texte l'ajoute (« et 2 autres nouveautés dans ton carnet »). `urgent` passe toujours, de jour.
- **Appareil** : `apps/web/public/push-sw.js`, chargé par `workbox.importScripts` dans `apps/web/vite.config.ts`. Deux gestionnaires : `push` (affiche la notification, `tag` = clé du signal) et `notificationclick` (ouvre ou ramène MTM sur le lien).
- **Réglages**, nouvel écran intérieur `/reglages`, ouvert depuis l'accueil : activer les notifications (la permission n'est demandée qu'au clic), types reçus, heures calmes, « Afficher les montants dans les notifications » (éteint par défaut). Réglage synchronisé sous la clé `notifications`.
- Routes : `GET /api/push/key`, `POST /api/push/subscribe`, `POST /api/push/unsubscribe`.
- Tests : le vecteur de l'annexe A de la RFC 8291 pour le chiffrement ; l'envoi avec un faux `fetch` (heures calmes, un par jour, urgence, abonnement supprimé après 410).

### 5.4 Accueil « Aujourd'hui » et carnet de route

Voir `maquette.jpg`.

- **Bloc jaune** : s'il existe un signal `action` ou `urgent` non lu de moins de 3 jours, il prend la place de « Cette semaine » avec son geste. Sinon « Cette semaine » reste tel quel. Toujours un seul aplat jaune par écran.
- **Carnet de route** : les 3 derniers signaux, du plus récent au plus ancien. Lien « Tout le carnet » vers l'écran intérieur `/carnet` (même principe que `/historique`).
- « Ce qui a changé » disparaît de l'accueil : ses nouveautés deviennent des entrées du carnet, avec leur source.
- Sur ordinateur : bloc jaune sur toute la largeur, puis carnet à gauche, argent et sécurité à droite (grille `.layout` existante).

### 5.5 Santé des banques

- `apps/web/src/Banks.tsx` : chaque connexion affiche « Accord valable jusqu'au … » et un bouton « Renouveler l'accord » (même parcours que « Connecter une banque »).
- Les signaux `accord` et `muette` portent ce même bouton dans le carnet.

## 6. Lots suivants

### Lot 2 : comptes complets

1. **Devises.** Ne plus écarter un compte en devise. `Account` gagne `currency`. Les événements portent déjà `currency` et `rate`. `pickBalance` choisit le solde dans la devise du compte. Taux du jour : taux de référence de la BCE (`eurofxref-daily.xml`). Pour une devise que la BCE ne publie pas (le dirham), chercher une source publique gratuite et la vérifier ; à défaut, afficher le compte dans sa devise, hors du total, avec une phrase qui le dit. Un nouveau solde est écrit quand le montant ou le taux change.
2. **Comptes saisis à la main.** Le signal `pointage` ouvre directement « Mettre à jour le solde ».
3. **Boursorama.** Aucun code propre : la banque apparaît dans la liste. Parcours à suivre, section 9. Ajouter dans Comptes un bloc « Je change de banque », affiché quand deux banques ont un compte courant : nouvelle banque connectée, ancien compte à zéro, puis « Ne plus suivre ce compte » (l'historique est gardé). Le lot 3 le complète.

### Lot 3 : mouvements

1. **Accord.** À la connexion, une case « Lire aussi mes mouvements », avec ce que cela permet et ce qui reste privé. Elle règle `transactions` dans `connect`. Les connexions existantes restent en soldes seuls jusqu'à leur reconnexion. Corriger la phrase de `Banks.tsx` (« ni le détail de tes opérations ») et le README.
2. **Lecture.** Lire la référence de l'API (`GET /accounts/{uid}/transactions`, pagination, statuts) avant de coder. Première lecture dans l'heure de l'accord : demander 12 mois, se replier sur 90 jours. Ensuite une lecture par jour, depuis le dernier jour connu moins 5 jours, pendant un passage d'arrière-plan. Table `transactions` (identifiant stable, compte, jour, montant signé, libellé, contrepartie, statut).
3. **Calculs**, nouveau fichier `packages/core/src/flows.ts`, fonctions pures testées sur des jeux inventés :
   - virements entre ses propres comptes (montants opposés à 3 jours près), exclus des revenus et des dépenses ;
   - mouvements réguliers (même contrepartie, tous les 27 à 33 jours, montant à 10 % près) ;
   - paie : le plus gros revenu régulier, et son jour habituel ;
   - par mois : entrées, sorties, mis de côté ;
   - profil observé : médiane des 3 derniers mois complets.
4. **Signaux.**

   | Type | Quand | Effet |
   | --- | --- | --- |
   | `paie` | La paie est vue | Bloc jaune : le geste du mois, avec le montant du plan |
   | `geste` | Un virement vers un livret ou un PEA est vu, pour au moins 80 % du montant prévu | Vérifié : l'action de la semaine se coche seule |
   | `paie-retard` | 5 jours après le jour habituel, rien | Info |
   | `profil` | Dépenses observées à plus de 15 % des dépenses déclarées, 2 mois de suite | Propose de mettre à jour la situation, en un geste |
   | `regulier` | Nouveau prélèvement régulier d'au moins 10 € par mois | Info |
   | `frais` | Frais bancaires vus dans le mois | Info, avec le total |
   | `creux` | Les prélèvements réguliers attendus avant la prochaine paie dépassent le solde du compte courant | Action |

   Un virement vers un compte que la banque ne transmet pas (le Livret A de LCL) propose un nouveau solde pour ce compte : « Tu as viré 600 € vers ton Livret A. Nouveau solde : 4 150 € ? ».
5. **Écran.** Dans Comptes, un bloc « Ce mois-ci » : entrées, sorties, mis de côté, et la liste des prélèvements réguliers. Pas de catégories ni de camembert : MTM n'est pas une application de budget.
6. **Bilan du mois par Claude.** Nouveau travail `bilan`, le 1er du mois, sans recherche. Il reçoit les totaux mensuels arrondis, l'écart au plan et les types de signaux du mois, jamais un libellé. Il rend : ce qui s'est passé, ce qui est bien fait, un ajustement. Affiché dans le carnet, annoncé par un signal.
7. **Changement de banque.** Le bloc du lot 2 liste les prélèvements réguliers encore vus sur l'ancienne banque, et dit quand la paie est arrivée sur la nouvelle.

### Lot 4 : se projeter

1. `packages/core/src/projection.ts`. Livrets : taux du jour, avec la mention « si le taux ne change pas ». Actions : trois hypothèses nommées et affichées (par exemple 0 %, 4 % et 7 % par an), présentées comme des hypothèses et jamais comme des probabilités, plus le rappel qu'une année à −30 % arrive. Écran Long terme : fourchette à 1, 5 et 10 ans. Accueil : bloc « Si tu continues ainsi » de la maquette.
2. **Dates qui comptent**, en signaux : réserve complète (estimée), 5 ans du PEA (nouveau champ `openedOn` sur le compte), plafond d'un livret atteint à 90 %, vérification annuelle du droit au LEP en janvier, dates publiques relevées dans les repères.
3. **Répartition** : part visée (`equityShare`) et part réelle, côte à côte. Signal quand l'écart dépasse 10 points, avec une explication et sans produit nommé.
4. **Versement mensuel** : à l'étape « investir », le virement vers le PEA est attendu chaque mois et vérifié par le lot 3. Le carnet compte les mois d'affilée.

### Lot 5 : court terme vivant

1. Signaux : ordre fictif exécuté, cours de sortie touché, ordre expiré, condition de niveau remplie, bilan de la semaine prêt.
2. Premier passage réel des cours : à l'ouverture de la simulation, contrôler que `prices` se remplit. Un refus d'EODHD devient un signal `cours`, visible dans le carnet.
3. Phrase de la leçon 2 sur le prix non garanti d'un ordre à seuil : à confirmer sur le site de l'AMF, puis citer la page.

### Lot 6 : placements réels

1. Valeur du jour : cours de clôture des titres détenus, lus avant ceux de la simulation dans la limite de 20 lectures par jour. La courbe passe à la valeur du jour, le prix d'achat reste affiché à côté.
2. Import du PEA : lecture de l'export de la banque (`packages/core/src/csv.ts`). Le format réel est à relever sur un vrai export : la personne fournit la ligne d'en-tête, pas ses montants.

### Lot 7 : finitions

1. Une seule animation : le point du sentier se remplit quand une étape est franchie. Rien si le système demande moins de mouvement.
2. « Masquer les montants » : un réglage qui floute les montants jusqu'au toucher.
3. Raccourcis de l'icône (manifeste) : Accueil, Carnet, Comptes.

## 7. Coût et données

| Sujet | Effet |
| --- | --- |
| Notifications | Gratuites |
| Enable Banking | Inchangé : gratuit en mode restreint |
| Claude | Environ 0,05 $ de plus par mois (bilan). Total attendu : 3 à 6 $ par mois |
| Chez Anthropic, en plus | Totaux mensuels observés, arrondis. Aucun libellé, aucune contrepartie |
| Chez Google (notifications) | Un contenu chiffré que Google ne peut pas lire, et l'adresse d'abonnement de l'appareil |
| Dans la base de MTM, en plus | Signaux, abonnements aux notifications, puis mouvements bancaires (lot 3) |

## 8. Vérifications, pour chaque lot

1. `npm run typecheck`, `npm test`, `npm run build`.
2. Parcours à l'écran sur téléphone (375 px), fenêtre moyenne et ordinateur, en clair et en sombre, avec des données inventées. Aucun débordement.
3. Passage planifié en local : `npx wrangler dev --test-scheduled`, puis `curl "http://localhost:8787/cdn-cgi/handler/scheduled"`.
4. Ne jamais lire un montant ni un libellé dans la base de production. Les contrôles en production portent sur des comptages, des dates et des états.
5. Dire ce qui n'a pas pu être vérifié : réception d'une notification sur le vrai téléphone, réponse réelle d'une banque.

## 9. Ce que la personne fait elle-même

| Quand | Quoi |
| --- | --- |
| Lot 1 | Dans MTM installé sur le Pixel : Réglages, « Activer les notifications », puis accepter la demande de Chrome. |
| Lot 2, à l'ouverture du compte Boursorama | 1. Dans l'espace Enable Banking, relier les nouveaux comptes à l'application MTM, comme pour LCL et Revolut. 2. Dans MTM : Comptes, « Connecter une banque », Boursorama Banque. 3. Garder LCL connectée pendant la transition. 4. Une fois LCL vidée : « Ne plus suivre ce compte ». |
| Lot 2 | Vérifier dans l'espace Enable Banking si le Livret A de LCL peut être relié. Sinon il reste saisi à la main. |
| Lot 3 | Reconnecter chaque banque en cochant « Lire aussi mes mouvements ». |
| Lot 6 | Télécharger un export de son PEA et donner sa première ligne. |

## 10. Règles d'exécution

- Dépôt `AbdennourKerPro/mtm`, compte GitHub personnel seulement : vérifier `gh api user -q .login` avant tout envoi.
- Tout envoi sur `main` publie en production : demander l'accord de la personne avant chaque envoi, lot par lot.
- Commentaires de code en français. Textes affichés avec l'apostrophe « ’ ». La police Archivo n'a pas le « ᵉ » : écrire « 6e ».
- Tests et essais avec des données inventées. Aucune clé, aucun mot de passe, aucun solde demandé à la personne.
- Mettre à jour `README.md` à la fin de chaque lot.
