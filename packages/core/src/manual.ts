import { RHYTHM } from "./monthly.ts";
import { ACTIVE, LESSONS, LEVELS } from "./active.ts";
import { CASH_GAIN, describeCash, PLATFORM_NOTES } from "./cash.ts";
import { type Comparison, COST_YEARS, fundRows, PLATFORM_NAMES, type PlatformId, type PlatformRow, platformRows, yearlyFees } from "./comparison.ts";
import { courseOf } from "./course.ts";
import { COURSE_PARTS, coursePath, COURSES } from "./courses.ts";
import { FLOWS } from "./flows.ts";
import type { Lesson } from "./lessons.ts";
import { LEXICON, type Word } from "./lexicon.ts";
import { courseText } from "./library.ts";
import { GESTURE_NAMES, gesturePath, PATH, WAYS } from "./path.ts";
import type { StepId } from "./plan.ts";
import { type Procedure, procedures } from "./procedures.ts";
import { BAD_YEAR, HYPOTHESES, YEARS } from "./projection.ts";
import { currentRules, type Fact } from "./rules.ts";
import { STEPS } from "./situation.ts";
import { WATCH } from "./watch.ts";

const n = (v: number) => v.toLocaleString("fr-FR");
const share = (v: number) => `${n(Math.round(v * 1000) / 10)} %`;

/**
 * Le mode d'emploi de MTM, pour l'assistant. Les mots entre « » sont ceux des boutons et des titres :
 * un test vérifie qu'ils existent encore dans l'application. À relire dès qu'un écran change.
 */
export const MANUAL = `Accueil [[/]]
- En haut, dans le bloc jaune : le geste utile du jour s'il y en a un, avec un bouton pour le faire et « J’ai vu » pour le passer. Sinon « Cette semaine », avec le geste en cours du parcours à long terme, « Ouvrir ce geste », et une action pour le court terme, que « C’est fait » coche.
- « Carnet de route » : les trois dernières nouvelles. « Tout le carnet » ouvre la suite.
- « Ton argent » : le total des comptes suivis, sa courbe, et « Voir les relevés ». « Masquer les montants » cache tous les montants de l'application sur cet appareil.
- Le total par usage : « Disponible tout de suite », « Placé pour longtemps », « Court terme ». La simulation est à part et ne compte jamais dans l'argent réel.
- « Ta sécurité » : le nombre de mois de dépenses couverts par les comptes courants et les livrets, et l'argent qui dort.
- « Si tu continues ainsi » ou « Si tu suis ton plan » : les prochaines dates et une fourchette dans cinq ans.
- En bas : « Voir ce qui a été envoyé » montre le texte transmis à Claude pour les conseils, « État des conseils » montre quand ils ont été écrits et permet « Demander de nouveaux conseils ».

Long terme [[/long-terme]]
- Trois vues : « Parcours », « Mes choix » et « Projection ».
- « Parcours » montre un seul geste à la fois, dans le bloc jaune, avec son explication et de quoi le faire. Le geste suivant prend sa place dès qu'il est fait. MTM constate ce qu'il peut sur les comptes (compte ajouté, réserve complète, argent mis de côté deux mois de suite, premier achat noté). Le reste se coche, et « Annuler » décoche.
- « Ton parcours », dessous sur téléphone ou à droite sur ordinateur : toutes les étapes. Toucher une étape montre ses gestes, et toucher un geste l'ouvre, même en avance. Pendant que la réserve se remplit, « En attendant, prépare la suite » propose les choix du PEA.
- « Mettre cette étape de côté », sous le geste en cours : quand la personne ne peut pas s'en occuper pour l'instant. Elle choisit une date de retour ou aucune, et MTM passe à l'étape suivante. À la date choisie, l'étape reprend sa place et le carnet de route le dit. « Reprendre cette étape » la ramène avant. Si les dettes, la réserve ou le PEA sont de côté, MTM ne propose pas d'investir en attendant. Un LEP de côté sort de l'ordre des livrets.
- Les gestes, étape par étape :
${(Object.keys(PATH) as StepId[]).map((s) => `  - ${STEPS[s]} : ${PATH[s].map((g) => `${GESTURE_NAMES[g]} [[${gesturePath(g)}]]`).join(", ")}`).join("\n")}
- Ordre des livrets, dans le geste « Range ta réserve sur des livrets » et dans Comptes, sous « Quel livret remplir en premier » : le livret garanti au taux le plus haut d'abord, jusqu'à son plafond. Le LEP n'y figure que si la personne y a droit ou en a un. À taux égal, le Livret A passe avant le LDDS. MTM dit aussi quelle somme déplacer vers un livret déjà ouvert et mieux payé.
- « Et un compte rémunéré, comme Trade Republic ou Revolut ? », sous cet ordre : ce que chaque livret et chaque compte rapporte en un an sur la même somme, impôt déduit, et s'il est entièrement garanti. Les offres de bienvenue n'y sont pas. MTM relève ces taux avec les tarifs des plateformes, environ une fois par mois. Le carnet de route prévient si une offre entièrement garantie rapporte au moins ${n(CASH_GAIN)} € de plus par an, impôt déduit, que l'argent déjà sur un livret.
- Quatre choix se fixent dans ces gestes : qui choisit les placements, la plateforme, le fonds et le jour du versement. MTM compare et trie par frais, la personne choisit. Il n'ouvre aucun compte.
- Les frais y sont cumulés sur ${COST_YEARS} ans : frais d'achat, frais fixes, droits de garde et frais annuels, pour le versement en actions du plan, avec des placements à ${HYPOTHESES.mid} % par an. Sans versement prévu, le calcul prend 100 € par mois et le dit.
- Plateforme : deux questions, « Ouvrir un compte dans une autre banque te convient ? » et « Tu veux que l’achat se fasse tout seul chaque mois ? ». Celles qui ne conviennent pas sont écartées, avec la raison. « La moins chère avec tes réponses » est un calcul de frais, pas un avis sur le service. À quelques euros près, elles sont à égalité. « À savoir avant de choisir » donne ce que les frais ne disent pas, pour Trade Republic.
- Changer de plateforme après l'ouverture passe par un transfert, plafonné à 150 €, qui garde la date du PEA.
- « J’ai un LEP » et « J’ai un PEA » ajoutent ce compte et font avancer le parcours. « Noter un achat » enregistre un achat passé chez la plateforme : MTM prépare la date, le nombre de parts au dernier cours connu, les frais et le versement, et la personne corrige d'après l'avis d'opéré. « Noter autre chose » ouvre le formulaire complet.
- Papiers, ouverture et achat programmé : les démarches relevées sur le site de la plateforme choisie, avec leur source.
- Un PEA ne se connecte pas à MTM : aucune connexion bancaire ne le transmet. MTM le suit par les virements vus sur le compte courant, les achats notés et les cours de Bourse.
- Sous les gestes « Premier achat » et « Tenir le cap » : la date des cinq ans du PEA, le dernier achat noté, et « Vérifier avec mon relevé », une fois par trimestre. « Oui, c’est pareil » garde ce contrôle, « Comparer un fichier CSV » corrige les écarts. Un fonds sans cours public affiche « Mettre à jour la valeur ».
- Le versement du mois, sous ces deux gestes et sur l'accueil : la part vers le fonds, la part vers le livret à remplir, et leur état. Il passe au mois suivant une semaine avant le jour choisi. Un achat noté clôt la part du fonds. Sans lecture des mouvements, MTM ne peut pas voir le virement vers le livret et le dit.
- « Et si ton fonds baisse beaucoup ? » : la personne écrit à froid ce qu'elle fera. MTM ressort sa phrase quand le fonds passe ${share(RHYTHM.fall)} sous son plus haut d'un an. Cette phrase n'est pas transmise à l'assistant.
- « Ton bilan de l’année », à partir du premier anniversaire du premier achat : somme investie, mois avec un achat, frais notés, répartition, et où diriger les prochains versements. MTM ne propose jamais de vendre.
- Mes choix [[/long-terme/choix]] : la situation, avec « Modifier ma situation », les quatre choix et la phrase en cas de forte baisse, chacun avec « Changer ». Modifier la situation recalcule tout le plan. Le revenu fiscal et le nombre de parts, facultatifs, disent si la personne a droit au LEP.
- Projection [[/long-terme/projection]] : « Où ça peut te mener », à ${YEARS.join(", ")} ans ; « Ta répartition », une fois les placements commencés, avec leur part réelle dans l'épargne au-delà de la réserve à côté de la part visée ; « Les mots à connaître », le lexique.

Court terme [[/court-terme]]
- Un parcours en ${LEVELS.length} niveaux : ${LEVELS.join(", ")}. « Commencer par les bases » le démarre.
- Niveau 1 : les huit leçons, chacune avec un quiz. Il faut ${share(ACTIVE.quizPass)} de bonnes réponses, et on peut recommencer autant qu'on veut. Leçons : ${LESSONS.map((title, i) => `${i + 1}. ${title} [[/court-terme/lecon/${i + 1}]]`).join(" ; ")}.
- Niveau 2 : une simulation avec ${n(ACTIVE.paperCash)} € fictifs, sur les cours de clôture de la Bourse de Paris. « Portefeuille fictif » montre les titres et les liquidités, « Journal » les ordres terminés. Toucher un titre permet de changer son cours de sortie ou de le vendre.
- Pour passer un ordre fictif, il faut une raison écrite et un cours de sortie. Un ordre passe à la clôture suivante, avec ${n(ACTIVE.fee)} € de frais simulés. Un ordre à cours limité attend ${ACTIVE.orderDays} jours au plus.
- « Tes règles » : au plus ${share(ACTIVE.maxLoss)} du portefeuille perdu si le cours de sortie est touché, au plus ${share(ACTIVE.maxWeight)} sur un titre, un cours de sortie qui ne descend jamais, ni levier, ni vente à découvert, ni produits dérivés. Un ordre hors règles est accepté mais compté comme tel.
- « Avant l’argent réel » : les leçons réussies, ${ACTIVE.closed} ordres fictifs clôturés, ${ACTIVE.weeks} semaines de simulation, les règles respectées sur 9 ordres sur 10, une baisse maximale sous ${share(ACTIVE.drawdown)}, et une réserve complète avec un premier versement à long terme. Le gain n'est jamais une condition : sur quelques semaines, il tient surtout à la chance.
- Niveaux 3 à 5, argent réel : plafond de ${ACTIVE.realShare.map(share).join(", puis ")} de ce qui est placé à long terme, avec au moins ${ACTIVE.realMonths} mois par niveau. Si la poche perd ${share(ACTIVE.setbackLoss)} des versements, retour à la simulation pendant ${ACTIVE.setbackDays} jours. MTM ne passe aucun ordre réel : la personne le fait chez son courtier, puis le note.
- « Bilan de la semaine » : rédigé par Claude à partir du journal fictif.

Cours [[/cours]]
- Tous les cours au même endroit, à lire dans l'ordre voulu. Chacun tient en quelques minutes, avec de vrais chiffres, leurs sources et trois questions qui ne bloquent rien. Un cours est marqué « Lu » une fois ses questions faites. « Lire ce cours » ouvre le prochain.
${COURSE_PARTS.map((p) => `- ${p.title} : ${p.courses.map((id) => `${COURSES[id]} [[${coursePath(id)}]]`).join(" ; ")}.`).join("\n")}
- « Préparer la simulation » reprend les huit leçons du court terme. Seuls leurs quiz comptent pour ouvrir la simulation.
- Sous un geste du parcours ou à côté des leçons du court terme, « Pour comprendre » mène au cours qui l'explique.
- « Les mots à connaître » : le lexique.

Comptes [[/comptes]]
- Les comptes regroupés par usage. Toucher le nom d'un compte change son nom ou son type, ou permet de ne plus le suivre. « Ajouter un compte » crée un compte tenu à la main, par exemple un livret que la banque ne transmet pas. « Mettre à jour le solde » change son montant.
- « Tes placements » : ce qui a été investi, l'écart avec la valeur du jour, les gains encaissés et les frais. « Ajouter une opération » note un achat, une vente ou un dividende.
- « Ce mois-ci » : ce qui est entré, sorti et mis de côté, et les paiements réguliers. Visible seulement si la lecture des mouvements a été acceptée. « Vérifier les mouvements » corrige un virement mal compris. Au premier virement vers la plateforme choisie, MTM demande si c'est pour le PEA, puis reconnaît les suivants.
- « Banques connectées » : « Connecter une banque » ouvre l'accord sur le site de la banque, pour six mois au plus. La case « Lire aussi mes mouvements » est facultative. « Renouveler l’accord » le prolonge ou change ce choix. « Déconnecter » arrête la lecture et garde l'historique des soldes. MTM ne peut faire aucun paiement et ne voit jamais les identifiants.
- « Non suivi » signale un compte que la banque transmet mais que MTM laisse de côté, par exemple une carte. Beaucoup de banques ne transmettent pas les livrets : il faut alors les ajouter à la main.
- « Je change de banque » suit le passage en cinq étapes : connecter la nouvelle, faire suivre la paie et les prélèvements, décider pour les livrets, vider l'ancienne, arrêter de la suivre.
- « Voir l’historique des opérations » ouvre l'historique [[/historique]] : achats, ventes et dividendes, « Importer un relevé » au format CSV, qui corrige aussi les opérations notées à la main, « Exporter l’historique ».

Carnet de route [[/carnet]]
- Ce que MTM a remarqué depuis deux mois : étape franchie, taux qui change, argent qui dort, accord bancaire qui se termine, date utile. Un point jaune signale un geste à faire.

Notifications [[/reglages]]
- « Activer les notifications » se fait sur chaque appareil. Une par jour au plus, sauf si un accord bancaire a pris fin. On y choisit les sujets, les heures calmes et l'affichage des montants.

Assistant [[/assistant]]
- C'est toi. On l'ouvre depuis tous les écrans avec « Poser une question », ou sous un geste avec « Une question sur ce geste ? ». La conversation disparaît quand l'application se ferme.

Comment MTM calcule
- Reste chaque mois : revenus moins dépenses déclarés.
- Réserve visée : trois mois de dépenses avec des revenus réguliers, six s'ils sont variables. Seuls les livrets en euros comptent.
- Part en actions : 50 % si la personne vendrait après une baisse de 30 %, 70 % si elle attendrait, 90 % si elle rachèterait. Au plus 50 % si l'argent peut servir dans 5 à 8 ans, et 0 % avant 5 ans. Le reste va sur des livrets.
- Ordre des étapes : crédits chers, LEP si la personne y a droit, réserve, PEA, puis versements mensuels.
- Argent qui dort : ce qui dépasse un mois de dépenses sur les comptes courants. MTM le signale à partir de ${n(WATCH.idle)} €.
- Projection : le même versement chaque mois, d'abord vers la réserve, puis selon la répartition du plan. Actions à ${HYPOTHESES.low} %, ${HYPOTHESES.mid} % ou ${HYPOTHESES.high} % par an, livrets à leur taux d'aujourd'hui dans la limite de leur plafond. Ni impôts, ni frais, ni hausse des prix. Une mauvaise année en Bourse y est comptée à −${share(BAD_YEAR)}.
- Rythme observé : la médiane de ce qui a été mis de côté les trois derniers mois complets, si les mouvements sont lus.
- Paiement régulier : reconnu quand un même prélèvement revient chaque mois, à ${share(FLOWS.tolerance)} près sur le montant.
- Valeur d'un placement : son dernier cours de clôture en euros s'il est connu, sinon son prix d'achat. Un compte en devise est converti au cours de la Banque centrale européenne, et ne compte ni dans la réserve ni dans l'argent qui dort.

Ce que MTM ne sait pas faire
- Passer un ordre réel, faire un virement, ouvrir un compte, remplir une déclaration d'impôts, suivre un cours en direct.
- Fonctionner entièrement hors connexion : les écrans et les saisies marchent, mais pas l'assistant ni la lecture des banques.`;

const words = (Object.keys(LEXICON) as Word[]).map((w) => `- ${w} : ${LEXICON[w]}`);

/** Les démarches relevées, une plateforme par ligne. */
const steps = (p: Procedure): string =>
  [
    `- ${PLATFORM_NAMES[p.id]}, ouverture : ${p.open.join(" ")}`,
    `Papiers : ${p.papers.length ? `${p.papers.join(" ; ")}.` : "liste non trouvée."}`,
    `Achat programmé : ${p.schedule ?? "non trouvé."}`,
    `Relevés : ${p.statement ?? "non trouvé."}`,
    `Lu le ${p.readOn}.`,
  ].join(" ");

/** Les offres annexes d'une plateforme, pour l'assistant. */
const offers = (p: PlatformRow): string =>
  [
    p.at100 !== undefined && p.at1000 !== undefined ? `Achat de 100 € : ${n(p.at100)} €. Achat de 1 000 € : ${n(p.at1000)} €.` : "",
    p.custody ? `Droits de garde : ${n(p.custody)} % par an.` : "",
    p.account === undefined ? "" : p.account ? "Compte bancaire obligatoire." : "Compte bancaire non obligatoire.",
    p.auto === undefined ? "" : p.auto ? `Achat automatique d'un ETF : ${n(p.auto.perOrder)} € pour 500 €.` : "Aucun achat automatique d'ETF trouvé.",
    p.house ? `Fonds maison en automatique : ${n(p.house.yearly)} % par an, dès ${n(p.house.min)} € par mois.` : "",
    p.managed ? `Gestion déléguée : ${n(p.managed.yearly)} % par an, dès ${n(p.managed.min)} €.` : "",
  ]
    .filter(Boolean)
    .map((t) => ` ${t}`)
    .join("");

/** Tout le contenu public des écrans. Rien n'y dépend de la personne, à part ce que ses propres écrans affichent à tous. */
/** Une leçon ou un cours en texte, tableaux compris, sans les réponses du quiz. */
const told = (name: string, l: Lesson) => [
  name,
  l.intro,
  ...l.sections.flatMap((s) => [
    `${s.title} :`,
    s.text,
    ...(s.table ? [`${s.table.caption} (${s.table.columns.filter(Boolean).join(" ; ")})`, ...s.table.rows.map((r) => `- ${r.join(" ; ")}`)] : []),
    ...(s.years ? [`${s.years.caption} (${s.years.columns.join(" ; ")})`, ...s.years.rows.map((r) => `- ${r.label} : ${r.values.map((v) => (v === null ? "?" : n(v))).join(" ; ")}`)] : []),
  ]),
  `Exemple : ${l.example}`,
  `À retenir : ${l.remember}`,
  "",
];

export const describeSite = (facts: Fact[], comparison: Comparison | null, read: Procedure[] | null = null): string =>
  [
    "MODE D'EMPLOI DE MTM",
    MANUAL,
    "",
    "LEXIQUE",
    ...words,
    "",
    "TROIS FAÇONS D'INVESTIR DANS UN PEA",
    ...Object.values(WAYS).map((w) => `- ${w.name}. Qui choisit : ${w.who} Ce qui reste à faire : ${w.work} Frais : ${w.fees} Lu le ${w.readOn}.`),
    "",
    "COMPARATIF DES PLATEFORMES (PEA, triées par frais d'un achat de 500 € par mois)",
    ...platformRows(comparison).map((p) => `- ${PLATFORM_NAMES[p.id]} : ${p.monthly === null ? "" : `${n(yearlyFees({ perOrder: p.monthly, perMonth: 0 }))} € par an, hors droits de garde. `}${p.how}${offers(p)} Lu le ${p.readOn}.`),
    "",
    "COMPARATIF DES FONDS MONDE (triés par frais)",
    ...fundRows(comparison).map((f) => `- ${f.name}, ${f.isin}, indice ${f.index}, ${n(f.fee)} % de frais par an${f.size === null ? "" : `, ${n(f.size)} millions d'euros`}.${(f.deals ?? []).map((d) => ` Chez ${PLATFORM_NAMES[d.platform]}, ${n(d.perOrder)} € de frais pour un achat de 500 €, dès ${n(d.min)} €.`).join("")} Lu le ${f.readOn}.`),
    "",
    ...describeCash(comparison, facts, currentRules(facts)),
    "",
    "CE QUE LES FRAIS NE DISENT PAS",
    ...Object.entries(PLATFORM_NOTES).map(([id, note]) => `- ${PLATFORM_NAMES[id as PlatformId]} : ${note.points.join(" ")} Lu le ${note.readOn}.`),
    "",
    "DÉMARCHES CHEZ CHAQUE PLATEFORME",
    ...procedures(read).map(steps),
    "",
    "COURS",
    ...COURSE_PARTS.flatMap((p) => p.courses).flatMap((id) => told(`Cours « ${COURSES[id]} » [[${coursePath(id)}]]`, courseText(id, facts, currentRules(facts)))),
    "LEÇONS DU COURT TERME",
    ...courseOf(facts).flatMap((l, i) => told(`Leçon ${i + 1} : ${LESSONS[i]}`, l)),
  ]
    .join("\n")
    .trimEnd();
