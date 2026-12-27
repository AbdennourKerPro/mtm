# Deux chemins et des conseils tenus à jour : plan d'exécution

Ce document suffit pour exécuter le chantier sans autre contexte. Maquettes de référence, avec des données fictives, dans ce dossier :

- `maquette.jpg` : téléphone (Accueil, Court terme, Long terme) ;
- `maquette-ordinateur.jpg` : Accueil sur ordinateur ;
- `maquette-ordinateur-court-terme.jpg` : Court terme sur ordinateur ;
- leurs sources `accueil.html`, `court-terme.html`, `long-terme.html`, et `maquette.css` qui contient les styles des nouveaux blocs, à reprendre dans `apps/web/src/style.css`.

Les montants, titres, taux et dates des maquettes sont inventés.

## 1. But

La personne débute complètement. Elle veut deux choses en même temps :

1. un plan de placement à long terme (ce que MTM fait déjà) ;
2. un guide d'investissement actif à court terme : apprendre, s'entraîner avec de l'argent fictif, puis prendre des risques réels petit à petit.

Elle veut aussi que les conseils des deux chemins soient **rédigés par l'IA et tenus à jour** avec l'actualité financière. Elle n'utilisera presque jamais l'assistant : l'IA doit travailler d'elle-même, à l'avance, et ses conseils doivent être déjà à l'écran quand elle ouvre MTM.

Aujourd'hui, le court terme est la dernière étape du plan, fermée, avec une seule mise en garde. Les conseils sont des textes écrits à la main dans le code, avec des taux relevés à la main (`RULES` dans `packages/core/src/plan.ts`, `PLATFORMS` dans `apps/web/src/Platforms.tsx`).

## 2. Principes

### Qui fait quoi

| Quoi | Qui | Pourquoi |
| --- | --- | --- |
| Tout chiffre sur la personne (réserve, versement, plafond, niveau) | Le code de `packages/core` | Un calcul se teste, un texte généré non |
| Taux officiels (Livret A, LEP, BCE) | Les interfaces publiques de la Banque de France et de la BCE | Source directe, sans interprétation |
| Autres faits publics (plafonds, fiscalité, frais des plateformes, dates à venir) | Claude avec recherche web, limité à des sites officiels, chaque fait avec sa source | Pas d'interface publique pour ces données |
| Explications, marche à suivre, bilan de la semaine, leçons | Claude, sans recherche, à partir des chiffres et des faits ci-dessus | C'est là que l'IA apporte quelque chose |

Claude ne recopie jamais un montant de la personne : il désigne le chiffre par son nom (`cushionMissing`, `monthlyEquity`...) et l'écran affiche la valeur calculée.

### Limites des conseils, à écrire dans chaque consigne

- Aucun signal d'achat ou de vente sur un titre nommé, aucune prévision de cours, aucune promesse de rendement.
- Un titre n'est nommé que pour expliquer un fait passé, ou parce que la personne l'a elle-même acheté ou vendu.
- Les comparatifs (plateformes, fonds) sont des tableaux de faits sourcés et datés, triés par un critère neutre (les frais), avec les critères de choix. MTM ne dit pas lequel prendre.
- Jamais d'effet de levier, de vente à découvert ni de produits dérivés, à aucun niveau.
- Chaque écran de conseils rappelle que ce n'est pas le conseil d'un professionnel agréé.

### MTM marche sans l'IA

Sans clé, sans réseau ou après un échec, les écrans affichent les textes calculés actuels (`stepTitle`, `why`, `StepText`). Les conseils de Claude les complètent quand ils existent. Le dernier conseil valide reste affiché avec sa date ; au-delà de 14 jours, l'écran le dit.

## 3. Nouvelle organisation

Quatre onglets, dans cet ordre :

| Onglet | Adresse | Question à laquelle il répond |
| --- | --- | --- |
| Accueil | `/` | Que faire cette semaine, sur chaque chemin ? |
| Long terme | `/long-terme` | Où en est mon plan de placement ? |
| Court terme | `/court-terme` | Où en est mon apprentissage de l'investissement actif ? |
| Comptes | `/comptes` | Combien j'ai, et où ? |

Écrans secondaires, sans onglet, avec un lien de retour : **Historique** (`/historique`, inchangé), **Assistant** (`/assistant`, ouvert par « Poser une question »), **Leçon** (`/court-terme/lecon/<n>`).

`/plan` redirige vers `/long-terme` avec `history.replaceState`, comme les anciennes adresses déjà redirigées.

| Aujourd'hui | Après |
| --- | --- |
| Onglet Plan | Onglet Long terme, mêmes étapes, plus le bloc « Comment faire, concrètement » dans l'étape en cours |
| Étape « Le court terme, en dernier » | Supprimée du plan. Le court terme a son onglet et son propre sentier |
| Onglet Assistant | Écran secondaire. Chaque bloc de conseils a un lien « Poser une question » qui l'ouvre avec le sujet déjà posé |
| Accueil : une prochaine étape | Bloc jaune « Cette semaine » : une action par chemin, côte à côte sur ordinateur |
| Taux relevés à la main | Section « Ce qui a changé », alimentée chaque semaine |
| Comparatif des plateformes écrit à la main | Tableau tenu à jour chaque mois, l'actuel servant de repli |

Icône de l'onglet Court terme : tracé dans `court-terme.html`. L'icône du drapeau reste à Long terme.

## 4. Écrans

### 4.1 Accueil

1. **Cette semaine** (seul aplat jaune). Deux voies : « Long terme, étape 2 sur 4 » et « Court terme, niveau 2 sur 5 ». Chacune : son sentier sans noms, un titre d'action, une phrase, un bouton vers l'écran. La voie long terme a aussi « C'est fait », qui enregistre l'action de la semaine.
   - Sans conseil de Claude : titre et phrase calculés comme aujourd'hui.
   - Court terme pas encore commencé : « Découvre l'investissement actif », bouton « Commencer », aucun sentier.
   - Sans compte ou sans situation : les blocs actuels (`FirstAccounts`, « Décris ta situation ») restent tels quels.
2. **Ce qui a changé** : trois éléments au plus, chacun avec date, titre, ce que ça change pour la personne, source et date de lecture. Section absente s'il n'y a rien.
3. **Ton argent** et **Ta sécurité** : inchangés. Les deux lignes de répartition gagnent, s'il existe, une ligne « Simulation, argent fictif » avec la mention « Ne compte pas dans ton argent ».
4. **Pied** : « Conseils rédigés par Claude le ..., à partir de tes chiffres arrondis et de sources publiques. Ce n'est pas le conseil d'un professionnel agréé. », puis « Voir ce qui a été envoyé » (le texte exact, dans une fenêtre) et « Poser une question ».

### 4.2 Long terme

L'écran Plan actuel, renommé. Dans l'étape en cours, sous le texte calculé : le bloc **Comment faire, concrètement** (quatre points au plus, rédigés par Claude, avec date et source) et le bouton « Poser une question sur cette étape ». L'étape PEA garde le comparatif. L'étape Investir gagne « Comparer les fonds monde » : critères de choix, puis tableau de faits (voir 7.5).

Corriger au passage `.steps li` en `.steps > li` dans la feuille de style : la règle actuelle déforme toute liste placée dans une étape.

### 4.3 Court terme

1. **Bloc jaune** : sentier des cinq niveaux avec leurs noms, action du moment, bouton (« Lire la leçon 3 », « Passer un ordre fictif »...).
2. **Portefeuille fictif** (à partir du niveau 2) : valeur, écart depuis le début, et la même somme placée sur le fonds monde de référence. Courbe à deux traits : le portefeuille en plein, la référence en pointillé. Positions avec nombre de titres et cours de sortie prévu. Liquidités fictives. Phrase sur les limites de la simulation.
3. **Bilan de la semaine** : « Ce que tu as bien fait », « À corriger », « À travailler cette semaine ». Absent s'il n'y a eu aucun ordre.
4. **Avant l'argent réel** : la liste des conditions du niveau suivant, chacune avec son avancement (voir 5).
5. **Leçons** : liste, faites ou non. **Tes règles** : replié.
6. **Journal** : chaque ordre avec sa raison, son cours de sortie prévu et son résultat.

Avant de commencer : une page d'entrée qui explique le parcours, rappelle la statistique de l'AMF déjà citée dans `Plan.tsx`, et un bouton « Commencer par les bases ». L'apprentissage et la simulation ne coûtent rien : ils sont ouverts tout de suite, quelle que soit l'étape du plan long terme. Seul l'argent réel attend.

### 4.4 Ordre fictif (fenêtre)

Champs : titre (recherche dans le catalogue), achat ou vente, nombre de titres, type d'ordre (au marché, à cours limité), **pourquoi** (texte, obligatoire), **cours de sortie si j'ai tort** (obligatoire à l'achat), durée prévue. Avant validation, l'écran affiche le montant, la part du portefeuille et la perte si le cours de sortie est touché, et signale toute règle dépassée sans bloquer : un ordre hors règles est permis, mais il compte dans le respect des règles.

### 4.5 Leçon

Texte court en sections, exemple chiffré, puis quatre à six questions à choix. Correction immédiate, à l'écran, sans appel réseau. Lien « Poser une question sur cette leçon ».

### 4.6 Assistant

Même écran qu'aujourd'hui, sans onglet. Il reçoit en plus les repères et les conseils en cours, pour répondre avec les mêmes faits que les écrans. Retirer de sa consigne la phrase disant qu'il n'a accès à aucun fait récent, et la remplacer par « tes seuls faits récents sont ceux fournis ci-dessous ».

## 5. Le parcours court terme

Constantes dans `packages/core/src/active.ts`, toutes modifiables au même endroit :

| Niveau | Nom | Ce qu'on y fait | Pour passer au suivant |
| --- | --- | --- | --- |
| 1 | Bases | 8 leçons et leurs quiz | Les 8 quiz réussis à 80 % |
| 2 | Simulation | 10 000 € fictifs, cours réels de clôture | 8 semaines, 10 ordres clôturés, règles respectées sur 90 % des ordres, baisse maximale du portefeuille inférieure à 15 %, **et** côté long terme : pas de crédit cher, réserve complète, premier versement fait |
| 3 | Petites mises | Argent réel, plafond de 1 % de ce qui est placé à long terme | 3 mois, règles respectées |
| 4 | Mises limitées | Plafond de 2,5 % | 3 mois, règles respectées |
| 5 | Poche complète | Plafond de 5 % (le `shortTermShare` actuel) | |

Le passage de niveau ne dépend jamais du gain : sur huit semaines, un gain tient surtout à la chance. L'écran montre quand même la comparaison avec le fonds monde.

**Règles de chaque ordre :** une raison écrite et un cours de sortie fixés avant l'achat ; perte prévue d'au plus 1 % du portefeuille ; au plus 20 % du portefeuille sur un titre ; un cours de sortie ne se déplace jamais vers le bas.

**Retour en arrière :** à un niveau réel, une perte de 25 % des sommes versées dans la poche ramène à la simulation pour quatre semaines. L'écran l'explique.

**Leçons (titres fixés dans le code, contenu rédigé par Claude) :** ce qu'est une action et qui fixe son cours ; les ordres ; frais et impôts d'un aller-retour ; taille d'un ordre et perte maximale ; lire un cours sans se raconter d'histoire ; diversification et corrélation ; les biais qui font perdre ; tenir un journal et se juger sur la méthode.

Le niveau n'est pas enregistré : `activeStatus(progression, statistiques fictives, plan)` le recalcule et renvoie, pour chaque condition, ce qui est fait et ce qui manque.

**Périmètre de ce plan :** niveaux 1 et 2 complets. Pour les niveaux 3 à 5, seuls le calcul du niveau, l'affichage du plafond et le bilan sur les opérations réelles de la poche `court` sont à faire : la personne n'y arrivera pas avant plusieurs mois.

## 6. Simulation

- **Compte fictif :** un compte ordinaire avec `paper: true`, enveloppe « Simulation », créé au passage au niveau 2 avec un versement de 10 000 €. Ses achats et ventes sont des événements `buy` et `sell` normaux : le calcul des positions, la synchronisation et le mode hors connexion sont réutilisés tels quels.
- **Étanchéité :** un compte `paper` ne doit entrer dans aucun total réel. `store.accounts` l'exclut à la source, comme les comptes masqués, et l'expose à part (`store.paper`). `readSituation` côté serveur l'exclut aussi. Un test le vérifie pour l'accueil, les comptes, le plan et le texte envoyé à Claude.
- **Ordres :** un document `order:<id>` par ordre (titre, sens, quantité, type, limite, raison, cours de sortie, durée, état). Le serveur l'exécute au prochain cours de clôture connu : au marché, au cours de clôture ; à cours limité, à la limite si le plus bas du jour l'a atteinte ; un cours de sortie devient une vente dès que le plus bas du jour le touche, à ce cours, ou au cours d'ouverture s'il est plus bas. Frais simulés : 1 € par ordre. Un ordre non exécuté expire après 30 jours.
- **Catalogue :** première version limitée aux titres cotés à Paris en euros (les actions du CAC 40 et quelques fonds indiciels), liste fixe dans `packages/core` avec ISIN, symbole et nom, relevée une fois chez le fournisseur de cours et relue. Pas de devise étrangère.
- **Titres suivis :** ceux détenus ou visés par un ordre, plus le fonds de référence. Quinze au plus avec l'offre gratuite (voir 8) ; au-delà, l'écran refuse le nouvel ordre et dit pourquoi.
- **Limites dites à l'écran :** exécution au cours de clôture, pas de carnet d'ordres, frais simplifiés. Dans la réalité, le résultat serait un peu moins bon.

## 7. Conseils par l'IA

### 7.1 Vue d'ensemble

Quatre travaux, dans `apps/worker/src/advice.ts`, tous avec `claude-opus-5-6` :

| Travail | Quand | Recherche web | Reçoit | Produit |
| --- | --- | --- | --- | --- |
| `reperes` | Chaque lundi | Oui, sites officiels | Rien de personnel | Faits publics sourcés, dates à venir |
| `conseils` | Après `reperes`, quand l'étape ou la situation change, ou sur demande (une fois par jour au plus) | Non | Situation arrondie, plan, repères, progression, journal fictif | Actions de la semaine, « ce que ça change pour toi », marche à suivre par étape, bilan |
| `lecons` | Au démarrage du court terme, puis chaque trimestre | Oui | Rien de personnel | Les 8 leçons et leurs quiz |
| `comparatifs` | Le 1er du mois | Oui, sites des plateformes et des émetteurs | Rien de personnel | Frais des PEA, fonds monde éligibles |

Les travaux qui cherchent sur le web ne reçoivent **aucune donnée personnelle** : aucune ne peut donc partir dans une requête de recherche.

### 7.2 Appel à Claude

Lire la compétence `claude-api` et la documentation avant de coder : les points ci-dessous viennent de la documentation du 27 décembre 2026 et doivent être revérifiés.

- **Traitement par lots** (`client.messages.batches`) : le Worker dépose la demande, puis relève le résultat à un passage suivant. Deux raisons : moitié prix, et aucun appel long dans le Worker, dont le temps de calcul est très limité sur l'offre gratuite de Cloudflare. La plupart des lots finissent en moins d'une heure.
- **Recherche web :** outil `web_search_20260318`, avec `allowed_domains`, `max_uses: 10`, `allowed_callers: ["direct"]` et `user_location` en France. Coût : 10 $ les 1 000 recherches, non réduit par les lots.
- **Sortie structurée :** `output_config.format` avec un schéma JSON pour chaque travail. Sur Opus 5.6, la sortie structurée ne porte pas les citations de la recherche : le schéma contient donc un champ `source` (adresse) par fait, et le code vérifie que cette adresse figure parmi les résultats de recherche de la même réponse **et** dans la liste des domaines autorisés. Un fait sans source vérifiée est écarté.
- **Si la combinaison lots, recherche et sortie structurée est refusée :** deux demandes, la première en texte avec recherche, la seconde sans outil qui met ce texte au format, les adresses étant extraites par le code.
- **Réglages :** pas de paramètre `thinking` ; `output_config.effort` à `high` pour `conseils` et `lecons`, `medium` pour les autres ; `max_tokens` 16 000.
- **Fins de réponse :** seule `end_turn` vaut succès. `pause_turn` : redéposer la suite. `refusal`, `max_tokens`, `schema_enforcement_failed` ou une erreur : échec, nouvel essai au passage suivant, trois essais au plus.

### 7.3 Garde-fous dans le code

- Validation de chaque réponse : schéma, longueurs, nombre d'éléments. Une réponse invalide est rejetée en entier.
- Chaque fait a une plage admise (un taux entre 0 et 10 %, un plafond entre 1 000 et 500 000 €). Hors plage : écarté.
- Les taux venus des interfaces officielles (voir 8) l'emportent toujours sur un taux trouvé par recherche.
- Texte brut seulement : aucun HTML ni Markdown n'est interprété. Les seuls liens affichés viennent des sources vérifiées, en `https`.
- Le contenu des pages web est une donnée, jamais une consigne : la consigne le dit, et aucun outil autre que la recherche n'est fourni.
- Aucune question, réponse ou donnée personnelle dans les journaux de Cloudflare : seulement la nature de l'erreur, comme dans `assistant.ts`.

### 7.4 Formes des réponses

```ts
type AmountRef = "capacity" | "cushionMissing" | "monthlyEquity" | "monthlySafe" | "shortTermCap";
interface Action { title: string; why: string; amount?: AmountRef } // « {montant} » dans title est remplacé par le chiffre calculé
interface Advice {
  week: { long: Action | null; court: Action | null };
  changes: { title: string; forYou: string; facts: FactId[] }[]; // 3 au plus
  steps: Partial<Record<StepId, { how: string[]; watch?: string }>>; // 4 points au plus par étape
  review: { good: string; fix: string; next: string } | null;
}
interface Fact { id: FactId; value: number; unit: "%" | "€"; since?: string; source: string; readOn: string }
interface Reperes { facts: Fact[]; dates: { day: string; title: string; source: string }[] }
```

`FactId` est une liste fermée dans le code : taux et plafond du Livret A, taux, plafond et conditions de revenu du LEP, plafond du PEA, prélèvement forfaitaire, prélèvements sociaux, taux de dépôt de la BCE, inflation. `Lesson` et `Comparison` suivent le même modèle : texte brut, source et date pour chaque fait.

### 7.5 Comparatifs

Deux tableaux : frais des PEA (les six plateformes de `Platforms.tsx`, même calcul de douze achats de 500 €) et fonds monde éligibles au PEA (nom, ISIN, frais annuels, taille, source : la page de l'émetteur). Triés par frais. Au-dessus : les critères de choix. En dessous : « MTM ne te dit pas lequel choisir ». La liste des domaines autorisés est relevée à l'étape 8.

### 7.6 Ce qui part chez Anthropic

Pour `conseils` : le texte actuel de `describeSituation`, le plan, les repères, la progression (niveau, leçons, conditions), les actions cochées, et le journal fictif : titres, quantités, raisons écrites, cours de sortie. Toujours sans nom, banque, compte ni revenu fiscal. Le texte exact de la dernière demande est gardé et affiché par « Voir ce qui a été envoyé ». Toute donnée ajoutée plus tard doit d'abord y apparaître. Anthropic garde les échanges 30 jours.

### 7.7 Coût

Estimation non mesurée : 3 à 6 $ par mois de crédits API (environ 0,30 $ par `reperes`, 0,15 $ par `conseils`, 0,60 $ par `comparatifs`, 1 $ par `lecons`). L'écran de diagnostic (étape 3) affiche les jetons réellement consommés.

## 8. Taux officiels et cours

**Taux, sans clé**, une fois par jour (testés le 27 décembre 2026 depuis un ordinateur, pas depuis un Worker) :

- Livret A : `https://webstat.banque-france.fr/api/explore/v2.1/catalog/datasets/mir1-m-fr-b-l23frla-d-r-a-2230u6-eur-o`, champ `series_last_two_obs_values` ;
- LEP : même adresse avec `mir1-m-fr-b-l23frlp-h-r-a-2250u6-eur-o` ;
- taux de dépôt de la BCE : `https://data-api.ecb.europa.eu/service/data/FM/D.U2.EUR.4F.KR.DFR.LEV?lastNObservations=1&format=csvdata`.

`RULES` devient une valeur par défaut : `currentRules(repères)` y superpose les faits vérifiés, et `buildPlan`, `describeRules` et les écrans reçoivent ces règles. La mention « ce taux a pu changer, vérifie-le » disparaît quand un relevé de moins de 35 jours existe.

**Cours : EODHD**, secret `EODHD_API_KEY`. Lire sa documentation avant de coder (`eodhd.com/financial-apis/api-for-historical-data-and-volumes`, `/api-limits`, `/terms-conditions`).

- Offre gratuite : 20 appels par jour, un an d'historique, Paris inclus. D'où la limite de 15 titres suivis, un appel par titre et par jour.
- Offre payante à 19,99 € par mois : 100 000 appels par jour, 30 ans d'historique. À proposer seulement si la limite gêne.
- Ses conditions permettent à un particulier de stocker et d'analyser les données, pas de les montrer à d'autres : MTM ne sert qu'à une seule personne.
- Aucune source gratuite officielle ne couvre largement la Bourse de Paris. Les adresses non officielles de Yahoo et le site d'Euronext interdisent la collecte automatique : ne pas les utiliser.
- Si la clé manque : la simulation affiche comment l'ajouter, le reste de MTM fonctionne.

## 9. Données et serveur

**Migration `0003_conseils.sql` :**

- `prices (asset, day, open, high, low, close, PRIMARY KEY (asset, day))` ;
- `jobs (id, kind, state, batch_id, input, input_hash, attempts, error, usage, created_at, updated_at)`, `state` parmi `attente`, `envoyé`, `fait`, `échec` ;
- `advice (kind PRIMARY KEY, generated_at, body, sources, input)` : la dernière version valide de chaque travail.

**Hors de la synchronisation :** les conseils et les cours sont trop gros pour la table `documents`, renvoyée en entier à chaque synchronisation. Nouvelle route `GET /api/advice` : conseils, repères, leçons, comparatifs, derniers cours des titres suivis, état des travaux. Le navigateur la garde dans un nouveau magasin IndexedDB (base en version 2) pour l'afficher hors connexion. Autres routes : `POST /api/advice/refresh` (une fois par jour au plus) et `GET /api/prices/:asset` pour l'historique d'un titre, en ligne seulement.

**Dans la synchronisation**, petits documents écrits par le navigateur : `active` (leçons lues, résultats des quiz, date de début), `order:<id>`, `week:<AAAA-Sxx>` (actions cochées). Le serveur met à jour `order:<id>` à l'exécution, avec la même requête que `bank.ts` pour les comptes.

**Passage planifié :** `"triggers": { "crons": ["*/30 * * * *"] }` dans `wrangler.jsonc`, et `export default { fetch, scheduled }`. À chaque passage, dans cet ordre, chaque tâche étant sans effet si elle est déjà faite :

1. une fois par jour : taux officiels, cours des titres suivis, exécution des ordres fictifs ;
2. le lundi : mettre `reperes` puis `conseils` en attente ; le 1er du mois : `comparatifs` ;
3. si la situation ou l'étape a changé depuis le dernier `conseils` (empreinte du texte envoyé) : le remettre en attente, une fois par jour au plus ;
4. déposer les travaux en attente, relever ceux qui sont finis.

Les heures sont en UTC. Essai local : `wrangler dev --test-scheduled`, puis appeler `/__scheduled` (à vérifier dans la documentation de Cloudflare). L'offre du compte Cloudflare n'a pas pu être lue : garder chaque passage léger, comme si c'était l'offre gratuite.

## 10. Étapes

Branche `feat/conseils`. Un commit par étape, chacune livrable seule. Après chaque étape : `npm run typecheck`, `npm test`, `npm run build`, puis contrôle à l'écran sur téléphone (375 px), fenêtre moyenne (900 px) et ordinateur (1 280 px), avec une base fictive. Aucune mise en ligne sans l'accord de la personne ; un push sur `main` déploie.

1. **Réorganisation.** Quatre onglets, redirection de `/plan`, Assistant et Leçon en écrans secondaires, étape `court` retirée de `buildPlan` (garder `shortTermCap`), bloc « Cette semaine » à deux voies avec les textes calculés, page d'entrée du court terme. Aucune IA.
2. **Taux officiels.** Passage planifié, relevé quotidien, `currentRules`, « Ce qui a changé » pour les taux (texte calculé).
3. **Conseils de Claude.** File de travaux par lots, `reperes` et `conseils`, garde-fous, `GET /api/advice` et son magasin local, intégration à l'Accueil et au Long terme, « Voir ce qui a été envoyé », « C'est fait », écran de diagnostic (état, date, erreur et jetons de chaque travail) ouvert depuis le pied de l'Accueil.
4. **Cours.** Catalogue, client EODHD, table `prices`, relevé quotidien, limite de 15 titres.
5. **Simulation.** `active.ts` (niveaux, conditions, règles, statistiques), compte fictif étanche, fenêtre d'ordre, exécution, écran Court terme, journal.
6. **Leçons.** Travail `lecons`, écran Leçon, quiz, niveau 1.
7. **Bilan de la semaine.** `conseils` reçoit le journal fictif et rend `review` et l'action court terme.
8. **Comparatifs.** Travail `comparatifs`, tableaux des PEA et des fonds, l'actuel `PLATFORMS` en repli.
9. **Assistant et finitions.** Contexte de l'assistant, « Poser une question » avec le sujet, README, nettoyage de ce qui ne sert plus.

Ensuite, hors de ce plan sauf demande : valeur du jour des placements réels grâce aux cours, relevé bancaire automatique chaque jour (à vérifier dans les règles d'Enable Banking), notifications.

## 11. Vérifications

- **Tests** (vitest, sans réseau : `fetch` simulé pour Anthropic, EODHD, la Banque de France et la BCE, comme `createApp(keys, request)` aujourd'hui) : niveaux et conditions ; exécution des ordres (marché, limite, cours de sortie, ouverture en baisse, expiration) ; étanchéité du compte fictif ; `currentRules` ; rejet d'une réponse invalide, d'un fait sans source, d'une source hors liste, d'un fait hors plage ; chaque fin de réponse ; trois essais puis échec ; file de travaux sur plusieurs passages.
- **À l'écran :** chaque écran sans conseil, avec conseil, avec un conseil de plus de 14 jours, sans clé, hors connexion ; court terme pas commencé, niveau 1, niveau 2 ; aucun débordement ; contrastes ; un seul aplat jaune.
- **Impossible avant la mise en ligne :** un vrai appel à Claude et aux fournisseurs, car les clés ne sont que chez Cloudflare. Après la mise en ligne, l'écran de diagnostic dit si chaque travail a réussi. La qualité des conseils se juge alors sur pièces, et les consignes s'ajustent.

## 12. Ce que la personne doit faire elle-même

- Avant l'étape 4 en ligne : créer un compte EODHD et ajouter la clé comme secret `EODHD_API_KEY` dans Cloudflare, comme pour les banques. Ne jamais lui demander de coller la clé dans la conversation.
- Vérifier dans la console Anthropic que la recherche web est activée pour son organisation (elle l'est par défaut).

## 13. Vocabulaire

| À éviter | À écrire |
| --- | --- |
| Trading, swing trading | Investissement actif, court terme |
| Paper trading | Simulation, argent fictif |
| Stop, stop-loss | Cours de sortie si j'ai tort |
| Thèse | Pourquoi j'achète |
| Position sizing | Taille de l'ordre |
| Drawdown | Baisse maximale |
| Benchmark, ETF monde | Fonds monde de référence |
| Briefing, insights | Cette semaine, Ce qui a changé |
