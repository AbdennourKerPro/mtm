# MTM

Assistant d'investissement personnel pour débuter, sur deux chemins en parallèle : un plan de placement à long terme, et l'apprentissage de l'investissement actif, d'abord avec de l'argent fictif. Claude rédige à l'avance les conseils des deux chemins, à partir de chiffres calculés par MTM et de sources publiques. Cinq onglets : Accueil, Long terme, Court terme, Cours, Comptes.

Application web installable, servie par un Worker Cloudflare sur mtm.abdennour.tech et protégée par Cloudflare Access. Ce dépôt ne contient que du code : les opérations vivent dans la base D1, les clés dans les secrets du Worker.

## Organisation

| Dossier | Contenu |
| --- | --- |
| `apps/web` | Application (React, Vite, hors connexion) |
| `apps/worker` | API, synchronisation, passage planifié, veille et notifications, conseils de Claude, cours de Bourse, banques et contrôle d'accès |
| `packages/core` | Journal, signaux, positions, prix de revient, indicateurs, plan par étapes, niveaux et simulation, lecture des CSV |
| `migrations` | Schéma de la base D1 |

## Développer

```sh
npm install
echo 'DEV_EMAIL=moi@example.com' > apps/worker/.dev.vars
npm run build && npm run db:local
npm run dev:api   # http://localhost:8787, API et version construite
npm run dev:web   # http://localhost:5173, rechargement à chaud
```

`npm test` et `npm run typecheck` tournent aussi sur chaque pull request.

## Affichage

- **Montants masqués** (`apps/web/src/amounts.tsx`) : réglage propre à chaque appareil. Les montants sont repérés dans le texte affiché par `findAmounts` et recouverts par un surlignage CSS, sans modifier la page. Les textes généraux (leçons, lexique, comparatifs) restent lisibles. Un lecteur d'écran lit toujours les montants. Le bouton n'apparaît pas si le navigateur ne connaît pas `CSS.highlights`.
- **Parcours à long terme** (`packages/core/src/path.ts`) : chaque étape du plan se découpe en gestes, et un seul est montré à la fois. `pathOf` en déduit l'avancement : ce que les comptes prouvent d'abord, puis ce que la personne a coché ou choisi (réglage « parcours »). Chaque geste a son adresse, `/long-terme/geste/<geste>`, et un texte écrit dans le code. Une étape impossible pour l'instant se met de côté (`aside`, avec ou sans date de retour) : `buildPlan` passe à la suivante, et elle revient seule à sa date, avec un signal `reprise`.
- **Comparatifs du PEA** (`packages/core/src/comparison.ts`, `Decide.tsx`) : `rankPlatforms`, `rankFunds` et `wayCost` trient par frais cumulés sur dix ans, d'après deux réponses. Tarifs relevés à la main dans `BY_HAND`, puis chaque mois par Claude.
- **Suivi du PEA** (`packages/core/src/tracking.ts`, `apps/web/src/Follow.tsx`) : aucune connexion bancaire ne lit un PEA. MTM reconnaît les virements vers lui, prépare l'achat à noter (`purchaseDraft`), compare un relevé au journal (`reconcile`) et garde les valeurs saisies à la main (réglage `valeurs`) pour un fonds sans cours public.
- **Rendez-vous du mois et cap** (`packages/core/src/monthly.ts`, `apps/web/src/Rhythm.tsx`) : `monthCard` suit les deux parts du versement mensuel, `yearReview` fait le bilan au premier anniversaire puis chaque année, `fallOf` repère une baisse de 10 % sous le plus haut d'un an. La phrase écrite par la personne pour ce jour-là (`fall`) ne part jamais chez Claude.
- **Démarches** (`packages/core/src/procedures.ts`) : papiers, ouverture, achat programmé et relevés, par plateforme. Relevées à la main, puis chaque mois par Claude, pour toutes les plateformes : le choix de la personne n'est pas transmis.
- **Ordre des livrets** (`packages/core/src/savings.ts`) : `savingsLadder` range la réserve du livret garanti le mieux payé au suivant, dans la limite des plafonds relevés.
- **Comptes rémunérés** (`packages/core/src/cash.ts`) : `compareCash` met Trade Republic et Revolut à côté des livrets, sur la même somme et impôt déduit. `betterCash` ne signale qu'une offre entièrement garantie, au-delà de 20 € de gain par an, et se tait si la BCE a changé son taux depuis le relevé. Taux lus avec les comparatifs, sinon ceux de `BY_HAND`. `PLATFORM_NOTES` garde ce que les frais ne disent pas, relu à la main.
- **Sentier** (`Trail.tsx`) : l'appareil retient les étapes déjà vues comme franchies ; une nouvelle étape franchie remplit son point une seule fois, sauf si le système demande moins de mouvement.
- **Raccourcis de l'icône** : déclarés dans le manifeste (`vite.config.ts`).

## Déployer

Chaque fusion sur `main` applique les migrations puis publie le site. GitHub Actions a besoin d'un seul secret, `CLOUDFLARE_API_TOKEN`, avec les droits Workers Scripts, D1 et Workers Routes en modification.

Le journal est en ajout seul : la base refuse toute modification ou suppression d'un événement. Une correction est un nouvel événement.

## Connexions bancaires

Facultatives. Le Worker lit les soldes par [Enable Banking](https://enablebanking.com/docs/api/linked-accounts/), en mode restreint à ses propres comptes. L'accord demandé couvre les soldes, et les mouvements seulement si la personne coche la case. Jamais les paiements. Une banque est relue trois fois par jour en arrière-plan, et à l'ouverture de l'application si le dernier relevé a plus de six heures. À l'ouverture seulement, l'adresse IP et le navigateur de l'appareil sont transmis à Enable Banking, pour que la lecture ne compte pas dans le quota automatique de la banque.

Un compte dans une autre devise est converti au [cours de référence de la Banque centrale européenne](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml), relu toutes les six heures au plus. Le dirham des Émirats, que la BCE ne publie pas, passe par sa parité fixe avec le dollar. Sans cours connu, le solde n'est pas mis à jour. Ces comptes entrent dans le total, mais ni dans la réserve ni dans l'argent qui dort.

« Je change de banque », dans Comptes, suit le passage d'une banque à l'autre : MTM constate la connexion et le compte vidé, la personne coche le reste. Le suivi est un réglage synchronisé, sous la clé `changement`.

### Mouvements

Avec cet accord, le Worker lit jusqu'à un an de mouvements dès le retour de la banque (90 jours si elle refuse plus), puis les cinq derniers jours une fois par jour (`apps/worker/src/moves.ts`). Seuls les mouvements en euros et comptabilisés sont gardés, 400 jours au plus, dans la table `transactions`. Ils sont effacés quand l'accord est redonné sans eux ou la banque déconnectée. Une panne de cette lecture ne touche pas les soldes.

Tout le reste est calculé par `packages/core/src/flows.ts` : virements entre ses propres comptes, épargne, échéances mensuelles, paie, totaux du mois. Une correction de la personne vaut pour toutes les opérations de la même contrepartie ; elle est gardée sous la clé `mouvements`.

1. Créer une application Production chez Enable Banking, avec l'adresse de retour `https://mtm.abdennour.tech/api/bank/callback`, et y relier ses comptes.
2. Ajouter deux secrets au Worker, depuis Cloudflare : `ENABLE_BANKING_APP_ID` et `ENABLE_BANKING_KEY` (contenu du fichier .pem). Ils ne passent jamais par ce dépôt.

## Conseils et assistant

Facultatifs. Ajouter le secret `ANTHROPIC_API_KEY` au Worker depuis Cloudflare suffit à les activer. Claude Opus 5.6 écrit les conseils et fait les recherches, Claude Sonnet 5.6 répond dans l'assistant (`apps/worker/src/model.ts`). Quand les demandes automatiques du mois atteignent 25 $, les suivantes attendent le mois d'après ; l'assistant n'est pas concerné.

Toutes les demi-heures, le Worker (`apps/worker/src/schedule.ts`) dépose des demandes par lots et relève les réponses prêtes :

| Travail | Quand | Recherche sur Internet |
| --- | --- | --- |
| `reperes` | Chaque semaine | Sites publics |
| `conseils` | Après `reperes`, ou quand la situation, l'étape ou le niveau change. Détaille les gestes restants de l'étape | Non |
| `comparatifs` | Tous les 30 jours | Sites des plateformes et des émetteurs |
| `demarches` | Tous les 30 jours | Sites des plateformes |
| `bilan` | Du 1er au 10, quand le mois précédent est entièrement lu | Non |

Les consignes et le contrôle des réponses sont dans `apps/worker/src/writers.ts`. Une réponse hors format est rejetée, un fait sans page réellement lue sur un domaine autorisé est écarté, et les montants de la personne sont toujours insérés par le code. Les travaux qui cherchent sur Internet ne reçoivent rien de personnel. Sans conseil valide, les écrans affichent leurs textes calculés. L'accueil montre l'état de chaque travail et les jetons consommés.

Ce qui part sur la personne est produit par `describeSituation` (totaux arrondis par type de compte, placements au prix d'achat et à la valeur du jour, revenus et dépenses, résultats du plan), `describeActive` (niveau et journal fictif) et `describeFlows` (entrées, sorties et épargne des trois derniers mois complets, arrondies). Le bilan du mois reçoit aussi le type des faits remarqués, sans nom, montant ni date. Le texte exact est affiché dans l'application. Ni nom de banque connectée ou de compte, ni revenu fiscal, ni journal réel, ni libellé d'un mouvement. Rien de tout cela n'est écrit dans les journaux de Cloudflare.

### Assistant

`apps/worker/src/assistant.ts` envoie à chaque question deux textes :

- **Le site**, le même pour tous et gardé cinq minutes en cache chez Anthropic : mode d'emploi, lexique, cours et leçons sans les réponses des quiz, comparatifs, démarches des plateformes (`packages/core/src/manual.ts`). Quand un écran change, relire `MANUAL` : un test vérifie que chaque bouton ou titre cité entre « » existe encore dans le code.
- **La situation**, affichée telle quelle dans l'écran : totaux arrondis, projection, geste en cours, choix du parcours avec le nom de la plateforme et du fonds (`decisions.ts`, seulement quand une question est posée), versement du mois, conseils en cours, nouvelles du carnet sans montant ni nom.

Pour un « et si », Claude appelle l'outil `simuler`. MTM refait le plan et la projection, ou compare des frais sur 5, 10 et 20 ans (`packages/core/src/whatif.ts`), affiche le texte rendu à Claude et n'enregistre rien. Quatre calculs au plus par question. Claude désigne un écran par `[[/comptes]]`, que l'application change en lien si l'adresse est connue. Le coût affiché est estimé d'après les jetons consommés et les tarifs inscrits dans `PRICES`.

## Projection

`packages/core/src/projection.ts` répète le même versement chaque mois pendant dix ans : la réserve d'abord, puis la répartition du plan. Le versement est la médiane de ce qui a été mis de côté les trois derniers mois complets, sinon celui du plan. Les livrets suivent leur taux du jour dans la limite de leur plafond, les placements trois hypothèses nommées (`HYPOTHESES`). Ni impôts, ni frais, ni inflation. Le calcul se fait sans Claude ; l'assistant en reçoit seulement les résultats arrondis à la centaine.

Le même calcul donne la part visée et la part réelle des placements. MTM signale aussi un écart de plus de dix points, un livret presque plein, les cinq ans d'un PEA (`openedOn`), le droit au LEP en janvier, un versement mensuel fait ou oublié, et les dates publiques trois jours avant.

## Veille et notifications

À la fin de chaque passage planifié, `watch` (`packages/core/src/watch.ts`) relit l'état du moment et en tire des signaux : étape franchie, taux qui change, argent qui dort, accord bancaire qui se termine. Tout est calculé et rédigé par le code, sans Claude. Chaque signal a une clé stable, donc n'est enregistré qu'une fois (table `signals`). Ils forment le carnet de route de l'application.

La simulation a les siens : ordre fictif passé ou expiré, vente ou cours de sortie touché, condition du parcours remplie. Un signal `cours` apparaît si EODHD refuse la clé, ou si aucun cours n'arrive pendant plus de cinq jours, pour la simulation comme pour les placements réels.

Les notifications passent par Web Push, sans service payant (`apps/worker/src/push.ts`) : contenu chiffré pour l'appareil, une par jour au plus sauf urgence, rien pendant les heures calmes, aucun montant sauf réglage contraire. Le Worker crée lui-même ses clés de signature au premier besoin et les garde dans la base (`advice`, clé `vapid`). Effacer cette ligne oblige à réactiver les notifications sur chaque appareil.

## Cours et leçons

L'onglet Cours réunit douze cours libres et les huit leçons. Les titres et l'ordre sont dans `packages/core/src/courses.ts`, les textes dans `basics.ts` (vue d'ensemble et long terme) et `trading.ts` (court terme), avec leurs sources. Les taux, plafonds et impôts suivent les repères de la semaine ; les années passées et les tarifs des plateformes sont figés au jour de lecture indiqué sous chaque cours. Rien n'y est bloquant : un cours est lu quand ses trois questions sont faites (`choices.courses`).

Les huit leçons du court terme et leurs quiz sont écrits dans `packages/core/src/course.ts`. Seule la leçon 3 change toute seule : ses taux d'impôt et de taxe suivent les repères de la semaine.

## Valeur du jour et import

Les titres détenus sur les comptes suivis sont comptés à leur dernière clôture en euros (`computePortfolio`, `wealthHistory`), et à leur prix de revient sans cours connu. Le Worker lit ces cours avant ceux de la simulation, dans la même limite de 20 lectures par jour. Un titre du catalogue est reconnu directement ; les autres sont cherchés une fois par code ISIN, à Paris de préférence, et l'association est gardée dans la table `advice` (clé `titres`). Le cours du fonds choisi dans le parcours est lu aussi, avant le premier achat. Seul le code du titre part chez EODHD, jamais la quantité, et il n'apparaît pas dans les journaux de Cloudflare. Le plafond du court terme reste calculé sur le prix de revient.

L'import (`packages/core/src/csv.ts`) saute les lignes au-dessus des colonnes, déduit les frais ou le prix absents du montant net, et refuse une ligne dont le montant contredit la quantité et le prix. Aucun vrai export de BoursoBank n'a encore été essayé.

## Simulation

Les ordres fictifs sont des réglages synchronisés (`order:<id>`, écrits par l'appareil) et leurs exécutions aussi (`fill:<id>`, écrites par le Worker). Ils ne passent jamais par le journal réel. Les règles et les seuils de chaque niveau sont dans `ACTIVE` (`packages/core/src/active.ts`).

Les cours de clôture viennent d'[EODHD](https://eodhd.com/financial-apis/api-for-historical-data-and-volumes), avec le secret `EODHD_API_KEY`. L'offre gratuite donne 20 lectures par jour, d'où 15 titres suivis au plus. Ses conditions couvrent un usage personnel : ne pas montrer ces cours à d'autres.

## Chiffres à relire

Les taux du Livret A, du LEP et de la BCE sont relevés chaque jour à la source (`apps/worker/src/rates.ts`). `RULES` (`packages/core/src/rules.ts`) ne sert que si ce relevé manque. Restent à relire à la main, une fois par an : la composition du CAC 40 (`packages/core/src/market.ts`) et les tarifs et les taux de secours (`BY_HAND` dans `comparison.ts` et `cash.ts`), avec les points à savoir de `PLATFORM_NOTES`.

Pour essayer le passage planifié en local : `npx wrangler dev --test-scheduled` dans `apps/worker`, puis `curl "http://localhost:8787/cdn-cgi/handler/scheduled"`.
