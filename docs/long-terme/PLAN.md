# Long terme guidé : plan d'exécution

Plan écrit le 30 décembre 2026, à exécuter avec Opus, lot par lot. Il ne concerne que le chemin long terme et l'assistant. Maquette de l'écran : [maquette.html](maquette.html), image [maquette.jpg](maquette.jpg).

## 1. Diagnostic

| Constat | Détail |
| --- | --- |
| Tout est sur une page | « Long terme » empile la situation, cinq étapes en accordéon, deux comparatifs, la répartition, la projection et le lexique (`apps/web/src/Plan.tsx`). Rien ne dit quoi regarder en premier. |
| Une étape n'est pas un geste | « Ouvre un PEA » cache cinq décisions et démarches. MTM les laisse à la personne. |
| MTM compare sans aider à trancher | Les tableaux listent des tarifs. Aucun choix n'est retenu, donc rien n'en découle : ni mode d'emploi propre à la plateforme, ni fonds suivi. |
| Une question n'a pas de réponse | Qui choisit les fonds : la personne ou la plateforme ? L'écran suppose la première réponse sans le dire. |
| Les livrets sont traités en bloc | MTM dit « garde cette somme sur un livret », sans dire lequel, dans quel ordre, ni quoi faire quand l'un est plein. |
| Deux sources pour l'action de la semaine | Le code calcule l'étape, Claude rédige l'action. Les deux peuvent diverger. |
| Le suivi s'arrête à l'ouverture | Une fois le PEA ajouté, MTM attend qu'on saisisse les achats. Il ne relie pas le virement vu à la banque à l'achat à noter. |

## 2. Réponses aux questions posées

Faits lus le 30 décembre 2026. Les tarifs changent : MTM les relit chaque mois (section 8).

### Qui choisit les fonds ?

La personne choisit la façon de faire, une fois. Trois façons existent, parfois dans le même PEA :

| Façon | Qui choisit les placements | Ce que fait la personne | Frais relevés |
| --- | --- | --- | --- |
| Gestion libre | La personne : un fonds indiciel (ETF), choisi une fois | Un achat par mois, ou un achat programmé si la plateforme en propose | Frais du fonds, autour de 0,2 % par an, plus les frais d'achat de la plateforme |
| Fonds maison en versement automatique | La plateforme propose quelques fonds, la personne en prend un | Rien après la mise en place | 0,59 % par an chez BoursoBank, sans frais d'achat, dès 10 € par mois, investi le 10 du mois ([boursobank.com](https://www.boursobank.com/bourse/plan-epargne)) |
| Gestion déléguée (profilée, pilotée, sous mandat) | Un gérant, d'après un profil de risque. La personne ne peut plus passer d'ordre sur cette partie ([AMF](https://www.amf-france.org/fr/mon-intermediaire-me-propose-la-gestion-sous-mandat-de-quoi-sagit-il)) | Rien | 1,20 % par an chez BoursoBank, dès 100 € ([boursobank.com](https://www.boursobank.com/bourse/pea-plan-epargne-actions/gestion-profilee)) |

Le plan actuel de MTM repose sur la première façon : un seul fonds monde, acheté chaque mois. MTM doit le dire, montrer l'écart de frais en euros sur les chiffres de la personne, et la laisser confirmer.

### Livrets et PEA

Ce sont deux choses séparées. Les livrets (LEP, Livret A, LDDS) portent la réserve : argent sûr et disponible. Le PEA est une enveloppe pour des actions et des fonds : il ne contient pas de livret. MTM doit donc guider deux choix distincts : où ranger l'argent sûr, et quoi mettre dans le PEA.

### Peut-on connecter la plateforme ?

Pas le PEA lui-même. Les accès bancaires utilisés par MTM (Enable Banking) couvrent les comptes de paiement, pas les comptes de titres. Ce qui reste possible :

1. Voir partir le virement vers la plateforme, par les mouvements du compte courant déjà lus.
2. Proposer l'achat à noter, déjà rempli, dès que ce virement est vu.
3. Suivre la valeur chaque jour, par le cours de clôture du fonds (déjà en place).
4. Rapprocher le journal avec un relevé téléchargé chez la plateforme (import déjà en place).

Écarté : les services qui lisent un compte de titres en se connectant à la place de la personne avec ses identifiants. MTM ne voit jamais d'identifiants.

### Autres faits utiles

| Fait | Source |
| --- | --- |
| Frais d'un PEA plafonnés par la loi : ouverture 10 €, tenue de compte 0,4 % par an, ordre en ligne 0,5 %, transfert 15 € par ligne et 150 € au plus | [AMF](https://www.amf-france.org/fr/actualites-publications/actualites/plafonnement-des-frais-pour-le-pea-que-faut-il-retenir) |
| Trade Republic : achats programmés sans frais dans son PEA, achat ponctuel à 1 € | [traderepublic.com](https://traderepublic.com/fr-fr/pea), [aide](https://support.traderepublic.com/fr-lu/768-How-can-I-create-a-savings-plan) |
| BoursoBank : compte bancaire obligatoire pour ouvrir un PEA | [boursobank.com](https://www.boursobank.com/bourse/plan-epargne) |
| Fortuneo : achats sans frais sur une sélection de fonds Amundi, offre datée | [fortuneo.fr](https://www.fortuneo.fr/bourse/freetrade-amundi) |
| LDDS : plafond de 12 000 € | [Caisse d'Épargne](https://www.caisse-epargne.fr/epargner/livret-de-developpement-durable-et-solidaire/plafond/), à relire sur [service-public.gouv.fr](https://www.service-public.gouv.fr/particuliers/vosdroits/F2368) |

Non vérifié, à lire par l'exécutant avant d'écrire un texte affiché : achat programmé dans le PEA de Fortuneo et de Bourse Direct, liste des fonds monde proposés par chaque plateforme, seuil des achats sans frais chez BoursoBank, calcul des intérêts des livrets par quinzaine, ancienneté d'un PEA conservée lors d'un transfert, cours disponibles chez EODHD pour les fonds maison, présence de Trade Republic chez Enable Banking.

## 3. Principes

| Règle | Détail |
| --- | --- |
| Un geste à la fois | L'écran montre un seul geste à faire, avec son mode d'emploi. Le reste est replié. |
| MTM constate, la personne coche le reste | Un geste que MTM peut voir (compte ajouté, virement passé, achat noté) se coche tout seul. Les autres ont une case. |
| MTM trie, la personne choisit | Changement par rapport aux plans précédents : MTM classe les plateformes et les fonds d'après les réponses de la personne et des frais datés, et dit laquelle coûte le moins. Il n'y a ni note, ni avis sur la qualité, ni prévision. Le bouton dit « Choisir », jamais « Recommandé ». |
| Un choix fixé pilote la suite | Façon d'investir, plateforme et fonds sont enregistrés dans « Mes choix ». Les modes d'emploi, le versement du mois, l'import et l'assistant s'y adaptent. Chaque choix se change, avec ce que cela coûte. |
| Le code décide, Claude rédige | L'ordre des gestes, les tris et les montants viennent de `packages/core`, testés. Claude relève les tarifs publics et écrit le « pourquoi ». |
| MTM marche sans l'IA | Chaque geste a un texte écrit dans le code. Les relevés de Claude le complètent. |
| Rien de nouveau ne part sans être annoncé | Voir section 10. |
| Limites inchangées | MTM ne déplace pas d'argent, n'ouvre aucun compte, ne promet aucun rendement, et rappelle qu'il ne remplace pas un conseiller agréé. |

## 4. Le parcours : étapes et gestes

Les cinq étapes actuelles (`StepId`) restent : elles servent déjà aux signaux, aux conseils et à l'assistant. Chacune se découpe en gestes. Un geste de décision peut être préparé avant que son étape soit en cours : pendant que la réserve se remplit, la personne choisit déjà sa plateforme.

| Étape | Geste | Fait quand |
| --- | --- | --- |
| Crédits chers | Lister les crédits et leur taux | Coché |
| | Rembourser le plus cher d'abord | « Crédit coûteux » retiré de la situation |
| LEP | Vérifier le droit au LEP | Revenu fiscal et parts saisis dans la situation |
| | Demander l'ouverture à sa banque | Coché |
| | Ajouter le LEP dans MTM | Constaté : un compte LEP existe |
| Réserve | Voir où ranger la réserve (section 6) | Lu, bouton « J’ai compris » |
| | Programmer un virement le lendemain de la paie | Constaté par les mouvements, sinon coché |
| | Atteindre l'objectif | Constaté : réserve complète |
| PEA | Choisir qui choisit les fonds (section 5.1) | Façon enregistrée |
| | Choisir la plateforme (section 5.2) | Plateforme enregistrée |
| | Préparer les pièces demandées | Coché, liste propre à la plateforme |
| | Ouvrir le PEA et faire un premier versement | Coché, avec la date du versement |
| | Ajouter le PEA dans MTM | Constaté : un compte PEA existe |
| Versements | Choisir le fonds (gestion libre) ou noter le fonds ou le profil retenu | Fonds enregistré |
| | Mettre en place le versement du mois (section 7) | Jour choisi, puis virement constaté |
| | Noter le premier achat | Constaté : une opération d'achat existe |
| | Tenir le cap (section 7) | Jamais terminé : rendez-vous du mois et bilan annuel |

## 5. Les trois décisions guidées

### 5.1 Qui choisit les fonds

Trois cartes, une par façon de la section 2 : qui choisit, ce qu'il reste à faire chaque mois, frais relevés avec leur source, et le coût sur 10 ans calculé avec le versement en actions du plan et l'hypothèse moyenne de la projection (`HYPOTHESES.mid`). Une phrase dit que le plan de MTM repose sur la gestion libre et qu'on peut changer plus tard. Aucune carte n'est mise en avant. Bouton « Choisir cette façon » sur chacune.

Si la personne choisit la gestion déléguée ou un fonds maison, le geste « Choisir le fonds » devient « Noter ce que tu as retenu », et le tri des plateformes ne garde que celles qui proposent cette façon.

### 5.2 Quelle plateforme

Deux questions, puis un tri calculé par `rankPlatforms` :

1. « Ouvrir un compte dans une autre banque te convient ? » Oui ou non.
2. « Tu veux que l’achat se fasse tout seul chaque mois ? » Oui ou peu importe.

Règle du tri :

1. Écartées, avec la raison affichée : pas de PEA ; façon choisie non proposée ; compte bancaire obligatoire alors que la réponse 1 est non, sauf si c'est déjà une banque connectée ; pas d'achat automatique alors que la réponse 2 est oui ; versement inférieur au minimum.
2. Les autres, triées par frais cumulés sur 10 ans : frais d'achat de douze ordres par an au montant du plan, plus les frais annuels en pourcentage appliqués au capital projeté. Égalité : ordre alphabétique.
3. La première porte la mention « La moins chère avec tes réponses ». Une banque déjà connectée ou visée par « Je change de banque » porte « Ta banque » ou « Ta future banque ».
4. Sous la liste : « Ce tri porte sur les frais, pas sur la qualité du service », et la date de chaque relevé.

Bouton « Choisir » sur chaque ligne. Le choix se change dans « Mes choix », qui rappelle qu'un transfert de PEA coûte 150 € au plus.

### 5.3 Quel fonds (gestion libre)

1. Un texte court explique ce qu'un fonds monde contient, la différence entre un fonds qui réinvestit les dividendes et un fonds qui les verse, et où lire le document d'informations clés.
2. `rankFunds` garde les fonds monde du comparatif proposés par la plateforme choisie, et les trie par coût sur 10 ans : frais annuels du fonds plus frais d'achat chez cette plateforme.
3. Mention « Le moins cher chez {plateforme} » sur le premier. Bouton « Choisir ce fonds ».
4. « J’ai choisi un autre fonds » accepte un code ISIN, contrôlé par `isIsin`. MTM le suit sans le commenter.

Le fonds fixé est suivi au cours de clôture, sert au versement du mois et préremplit les achats.

## 6. Livrets : où ranger l'argent sûr

Règle calculée par `savingsLadder`, affichée dans l'étape Réserve et dans Comptes :

1. LEP, si la personne y a droit, jusqu'à son plafond, tant que son taux lu est le plus élevé.
2. Livret A, jusqu'à son plafond.
3. LDDS, jusqu'à son plafond : même taux que le Livret A.
4. Au-delà : MTM explique les familles possibles (fonds en euros, compte à terme, livret bancaire imposable) avec leurs critères, sans en classer une.

L'écran donne la répartition en euros avec les livrets que la personne a déjà, et le prochain livret à remplir. Il rappelle qu'on ne peut avoir qu'un livret de chaque sorte, et renvoie vers « Je change de banque » pour le passage chez BoursoBank : un Livret A ne se transfère pas, il se ferme puis se rouvre.

Nouveaux faits à relever : plafond du LDDS (`lddsPlafond`), ajouté à `FACTS` et au relevé `reperes`.

## 7. Après l'ouverture : versement du mois et cap

### Brancher la plateforme

1. Le compte PEA porte la plateforme choisie et la date du premier versement. MTM affiche « Ton PEA aura 5 ans le … » et le signale un mois avant.
2. Le premier virement vers la plateforme est confirmé une fois dans « Vérifier les mouvements ». Les suivants sont reconnus par la même clé (`MoveRules`).
3. À chaque virement reconnu, un signal « Versement vu : note ton achat » ouvre `OperationForm` déjà rempli : compte, fonds, date, montant, quantité estimée au dernier cours, frais de la plateforme. La personne corrige d'après l'avis d'opéré.
4. « Rapprocher avec un relevé », une fois par trimestre : l'import compare le relevé au journal et liste les écarts. Le format réel de chaque plateforme se relève sur la ligne de titres que la personne fournit.
5. Fonds maison ou gestion déléguée sans cours public : la valeur se met à jour à la main, MTM le rappelle chaque trimestre.

### Le rendez-vous du mois

Une carte « Ton versement de {mois} » sur l'accueil et dans le parcours, dès l'étape Versements : la part vers le livret à remplir, la part vers le fonds, et leur état : à faire, virement vu, achat noté. Le jour vient de la paie observée (`flows.pay`) ou du choix de la personne. Avec un achat automatique, la carte dit « Rien à faire, MTM vérifiera le {jour} ». Nouveau sujet de notification « Versement du mois », soumis aux règles existantes (une par jour, heures calmes, sans montant).

### Tenir le cap

1. Bilan annuel, à la date anniversaire du premier achat : la situation a-t-elle changé, part réelle en actions face à la part visée, frais payés dans l'année d'après le journal, projection mise à jour. Si la répartition s'écarte, MTM dit vers où diriger les prochains versements. Il ne propose jamais de vendre.
2. En cas de baisse : au geste « Choisir le fonds », la personne écrit ce qu'elle fera si son fonds baisse fortement. Quand le cours passe 10 % sous son plus haut d'un an, un signal affiche le fait, son propre texte et le rappel que le plan a été bâti avec une mauvaise année. Aucune prévision.

## 8. Relevés par Claude

| Relevé | Rythme | Contenu ajouté | Garde-fous |
| --- | --- | --- | --- |
| `comparatifs` (existant) | Mensuel | Par plateforme : frais d'un achat à 100, 500 et 1 000 €, achat automatique (minimum, frais, fonds maison ou non, frais annuels), gestion déléguée (frais annuels, minimum), compte bancaire obligatoire. Par fonds : réinvestit ou verse les dividendes, plateformes où il est proposé avec les frais d'achat. | Source sur le site officiel, bornes numériques, comme aujourd'hui. Recherches portées à 30 environ. |
| `demarches` (nouveau) | Mensuel | Par plateforme : pièces demandées et étapes d'ouverture d'un PEA, comment programmer un achat, où télécharger le relevé. | Texte public, écrit pour toutes les plateformes : le choix de la personne n'est pas transmis. Source officielle exigée. |
| `conseils` (existant) | Hebdomadaire | L'action « long » n'est plus rédigée par Claude : MTM fournit le geste en cours, Claude écrit le « pourquoi » et le mode d'emploi de ce geste. | Schéma réduit, clé par geste. |

Les valeurs relevées à la main (`BY_HAND`) sont complétées par l'exécutant depuis les pages officielles, pour que les écrans marchent avant le premier relevé.

## 9. Écrans

| Écran | Contenu |
| --- | --- |
| Long terme, « Parcours » | Le geste en cours dans le bloc jaune, avec « Étape 3 sur 4, geste 2 sur 5 ». Dessous, le contenu du geste : explication, questions, tri, cases. Puis « Ton parcours » : les étapes repliées, chacune avec son état. Toucher une étape montre ses gestes. Voir la maquette. |
| Long terme, « Mes choix » | Situation, façon d'investir, plateforme, fonds, jour de versement, texte en cas de baisse. Un bouton « Changer » par ligne. |
| Long terme, « Projection » | « Où ça peut te mener », « Ta répartition » et le lexique, déplacés tels quels. |
| Accueil | L'action long terme de « Cette semaine » est le geste en cours. La carte du versement du mois la remplace à partir de l'étape Versements. |
| Comptes | La répartition des livrets de la section 6. Le PEA affiche sa plateforme et son âge. |
| Ordinateur | Le geste en cours à gauche, « Ton parcours » en colonne à droite. |

Chaque geste a un bouton « Une question sur ce geste ? ».

## 10. Assistant

| Sujet | Changement |
| --- | --- |
| Ce qu'il sait du site | `MANUAL` réécrit pour les trois vues et les gestes. `describeSite` reçoit les trois façons d'investir, les comparatifs étendus et les démarches par plateforme. |
| Ce qu'il sait de la personne | Geste en cours, façon choisie, plateforme, fonds, jour et état du versement du mois, réponses aux deux questions. |
| D'où vient la question | Le bouton d'un geste transmet ce geste. Deux ou trois questions proposées par geste. La réponse peut renvoyer au geste par un lien. |
| Calculs | L'outil `simuler` accepte un changement « frais » : frais annuels et frais par achat, pour comparer deux façons ou deux plateformes sur 5, 10 ou 20 ans. |
| Limites | Il peut redire le résultat du tri de MTM, avec les chiffres et leur date, et expliquer une démarche chez la plateforme choisie. Il ne sort pas des plateformes et fonds des comparatifs, ne prédit rien, ne dit pas quand acheter ou vendre, et rappelle une fois qu'il n'est pas un conseiller agréé. |

Donnée nouvelle envoyée à Claude, seulement quand une question est posée : le nom de la plateforme et du fonds choisis. Jusqu'ici, aucun nom de banque ni de titre réel ne partait. L'écran « Ce qui est envoyé à Claude » l'annonce avant la mise en ligne. Les relevés planifiés n'envoient rien de plus.

## 11. Données et code

| Fichier | Rôle |
| --- | --- |
| `packages/core/src/path.ts` (nouveau) | `Choices` (façon, réponses, plateforme, fonds, jour, cases cochées, texte en cas de baisse), réglage synchronisé sous la clé « parcours », sur le modèle de `switch.ts`. `pathOf` rend les étapes et leurs gestes avec leur état. |
| `packages/core/src/comparison.ts` | Champs de la section 8, `rankPlatforms`, `rankFunds`, `costOver` (frais cumulés sur n années). |
| `packages/core/src/plan.ts` | Inchangé pour les étapes. `savingsLadder` s'y ajoute. |
| `packages/core/src/rules.ts` | Fait `lddsPlafond`. |
| `packages/core/src/flows.ts`, `watch.ts` | Virement vers la plateforme, signaux « versement vu », « PEA bientôt 5 ans », « bilan annuel », « baisse du fonds », sujet de notification « Versement du mois ». |
| `packages/core/src/whatif.ts`, `manual.ts`, `situation.ts`, `assistant.ts` | Section 10. |
| `apps/worker/src/writers.ts`, `schedule.ts` | Section 8. |
| `apps/web/src/Plan.tsx` | Scindé en `Path.tsx`, `Choices.tsx`, `Decide.tsx`. `Projection.tsx` et `Platforms.tsx` réutilisés. |

Pas de nouvelle table prévue : les choix sont un réglage synchronisé, les relevés passent par `contents`.

## 12. Lots, dans l'ordre

| Lot | Contenu | La personne voit |
| --- | --- | --- |
| 1. Le parcours pas à pas | `path.ts`, gestes et constats, les trois vues de Long terme, action de l'accueil tirée du geste, `conseils` réduit, `MANUAL` | Un seul geste à l'écran, le reste replié |
| 2. Livrets | `savingsLadder`, fait LDDS, virement programmé constaté | Où mettre chaque euro de sa réserve |
| 3. Décider | Trois façons, tri des plateformes et des fonds, comparatifs étendus, « Mes choix » | Sa façon, sa plateforme et son fonds fixés |
| 4. Ouvrir et brancher | Relevé `demarches`, PEA lié à la plateforme, virement reconnu, achat prérempli, rapprochement, âge du PEA | Un mode d'emploi propre à sa plateforme, et des achats à confirmer plutôt qu'à saisir |
| 5. Rendez-vous du mois et cap | Carte du mois, notification, bilan annuel, texte en cas de baisse | Un rituel mensuel, vérifié par MTM |
| 6. Assistant | Section 10 | Des réponses qui partent de son geste et de ses choix |

Chaque lot est publiable seul. Le `MANUAL` de l'assistant est relu à chaque lot.

## 13. Coût

Le relevé `comparatifs` double à peu près, et `demarches` s'ajoute : environ 1 $ de plus par mois sur les crédits API, à mesurer au premier passage. `conseils` coûte un peu moins. Chaque question à l'assistant envoie plus de texte commun, gardé en cache.

## 14. Vérifications, ce que la personne fait, règles

- Vérifications et règles d'exécution : sections 8 et 10 de [docs/veille/PLAN.md](../veille/PLAN.md). Branche par lot, données inventées, accord avant chaque envoi sur `main`.
- Tests à écrire : `pathOf` (chaque geste, constats, gestes préparés en avance), `rankPlatforms` et `rankFunds` (chaque motif d'écart, égalités), `costOver`, `savingsLadder`, reconnaissance du virement, libellés du `MANUAL`.

| Quand | Ce que la personne fait elle-même |
| --- | --- |
| Lot 3 | Répondre aux deux questions, choisir sa façon, sa plateforme et son fonds. |
| Lot 4 | Ouvrir le PEA chez la plateforme : MTM n'ouvre aucun compte et ne demande aucun identifiant. Confirmer le premier virement. Fournir la ligne de titres d'un relevé. |
| Lot 5 | Choisir le jour du versement, activer le sujet de notification. |

## 15. Points à confirmer avant d'exécuter

| Question | Choix par défaut |
| --- | --- |
| MTM peut-il afficher « La moins chère avec tes réponses » sur une plateforme et un fonds ? | Oui : c'est le guidage demandé. Le tri reste un calcul de frais, expliqué à l'écran. |
| Le nom de la plateforme et du fonds choisis peut-il être envoyé à Claude quand une question est posée ? | Oui, annoncé à l'écran. Sans cela, l'assistant ne peut pas expliquer une démarche précise. |
| Faut-il comparer d'autres plateformes que les six actuelles ? | Non pour commencer. Une plateforme s'ajoute en une ligne si la personne en nomme une. |
