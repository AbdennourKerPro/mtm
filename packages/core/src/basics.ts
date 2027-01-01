import type { Lesson, Question } from "./lessons.ts";
import type { Fact, FactId, Rules } from "./rules.ts";

/** Les cours du long terme, écrits et relus à la main. Taux, plafonds et impôts suivent les repères de la semaine ; les années passées ne bougent plus. */
export const READ_ON = "2027-01-01";
const SP = "https://www.service-public.gouv.fr/particuliers/vosdroits";
/** Fiche officielle de l'indice mondial, en euros, dividendes nets réinvestis : années 2012 à 2025. */
const MSCI = "https://www.msci.com/documents/10199/890dd84d-3750-4656-87f2-1229ed5a5d6e";
/** Le même indice, mois par mois depuis 1969 : années 2000 à 2011, krachs et durées recalculés à partir de ces valeurs. */
const MONTHLY = "https://curvo.eu/backtest/en/market-index/msci-world?currency=eur";
const INSEE = "https://www.insee.fr/fr/statistiques/4268033";
const LIVRET_A = "https://eco3min.fr/taux-livret-a-historique-dataset/";
const ACPR = "https://acpr.banque-france.fr/system/files/2026-06/20260630_AS180_revalorisation_2025.pdf";
const ACPR_BEFORE = "https://acpr.banque-france.fr/system/files/import/acpr/medias/documents/20220713_as140_revalorisation_2021_contrats_individuels.pdf";
/** Rapport annuel de l'Observatoire des produits d'épargne financière. */
const OPEF = "https://www.banque-france.fr/system/files/2026-07/OPEF2026.pdf";
const CENTURY = "https://www.jbs.cam.ac.uk/2025/report-stocks-have-far-outperformed-over-the-past-125-years/";
const MONTHLY_PLANS = "https://www.dai.de/fileadmin/user_upload/251231_MSCI_World-Rendite-Dreick_50_Jahre_Sparplan_Web.pdf";
const LUMP = "https://insights.aaii.com/p/dollar-cost-averaging-versus-lump";
const SPIVA = "https://www.paolofranzinelli.com/wp-content/uploads/2025/11/spiva-europe-mid-year-2025.pdf";
const GUARANTEE = "https://www.garantiedesdepots.fr/sites/default/files/2026-01/06-FGDR-Plaquette_Explicative-2025_FR_WEB.pdf";
const BONDS = "https://www.lafinancepourtous.com/pratique/placements/obligations/acquerir-des-obligations/";
const BOND_FUND = "https://www.ssga.com/de/en_gb/intermediary/etfs/state-street-spdr-bloomberg-euro-aggregate-bond-ucits-etf-dist-syba-gy";
const GOLD = "https://www.economiematin.fr/?p=210313";
const CAC = "https://www.boerse.de/statistik-beste-schlechteste-jahre/CAC-40/FR0003500008";
const SCAMS = "https://www.inc-conso.fr/content/banque/placements-financiers-evitez-les-arnaques";
const BLACKLIST = "https://www.abe-infoservice.fr/fr/liste-noire";

export const q = (question: string, choices: string[], answer: number, why: string): Question => ({ question, choices, answer, why });
export const pages = (...urls: string[]) => urls.map((url) => ({ url, readOn: READ_ON }));
export const num = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

/** Indice mondial, Livret A (taux moyen), prix : en % par an. */
export const PAST = {
  2012: [14.05, 2.25, 2.0],
  2013: [21.2, 1.58, 0.9],
  2014: [19.5, 1.15, 0.5],
  2015: [10.42, 0.9, 0],
  2016: [10.73, 0.75, 0.2],
  2017: [7.51, 0.75, 1.0],
  2018: [-4.11, 0.75, 1.9],
  2019: [30.02, 0.75, 1.1],
  2020: [6.33, 0.52, 0.5],
  2021: [31.07, 0.5, 1.6],
  2022: [-12.78, 1.38, 5.2],
  2023: [19.6, 2.92, 4.9],
  2024: [26.6, 3.0, 2.0],
  2025: [6.77, 2.16, 0.9],
} as const satisfies Record<number, readonly [number, number, number]>;
/** La décennie perdue de l'indice mondial, en euros. */
export const LOST = { 2000: -6.26, 2001: -12.18, 2002: -32.67, 2003: 10.52, 2004: 6.37, 2005: 26.41, 2006: 7.55, 2007: -2.45, 2008: -37.29, 2009: 25.58, 2010: 20.5, 2011: -2.45 } as const;

export interface Live {
  rules: Rules;
  /** Impôt sur les gains, tout compris, puis prélèvements sociaux d'un PEA. */
  flat: number;
  social: number;
  /** Taxe sur l'achat d'une grande action française. */
  purchase: number;
}
export const live = (facts: Fact[], rules: Rules): Live => {
  const get = (id: FactId, written: number) => facts.find((f) => f.id === id)?.value ?? written;
  return { rules, flat: get("pfu", 31.4), social: get("prelevementsSociaux", 18.6), purchase: get("taxeAchat", 0.4) };
};

export const essentiel = ({ rules }: Live): Lesson => ({
  intro: "Si tu ne lis qu’un cours, lis celui-ci. Il dit ce que tu peux faire de ton argent, ce que tu peux en attendre, et dans quel ordre avancer.",
  sections: [
    {
      title: "Trois usages, trois durées",
      text: "L’argent dont tu peux avoir besoin demain reste sur des livrets : il est garanti et disponible.\nL’argent dont tu n’auras pas besoin avant au moins cinq ans, et mieux, huit ou dix, peut aller sur des placements qui montent et descendent. C’est le long terme.\nLe trading consiste à acheter et revendre en quelques minutes, jours ou semaines. C’est une activité risquée, à tenter seulement avec une petite somme que tu acceptes de perdre.",
      table: {
        caption: "Placer longtemps ou trader",
        columns: ["", "Placer", "Trader"],
        rows: [
          ["Durée", "8 ans et plus", "Minutes à mois"],
          ["Ton temps", "1 h par mois", "Chaque jour ou semaine"],
          ["D’où vient le gain", "La croissance des entreprises", "Avoir raison avant les autres"],
          ["Frais", "Faibles", "À chaque ordre"],
          ["Ton argent", "La plus grande part", "5 % pour commencer"],
        ],
      },
    },
    {
      title: "Ce que tu peux en attendre",
      text: `Un livret rapporte peu, mais sans risque : ${num(rules.livretA.rate)} % par an pour le Livret A en ce moment.\nLes actions du monde entier ont rapporté environ 5,7 % par an de 2000 à 2025, en euros et dividendes compris. Dans cette moyenne, il y a des années à +30 % et une année à −37 %.\nAucun placement ne rapporte beaucoup sans risque. Si quelqu’un te le promet, c’est une arnaque.`,
    },
    {
      title: "L’ordre qui marche pour presque tout le monde",
      text: "1. Rembourser les crédits chers.\n2. Garder trois à six mois de dépenses sur des livrets.\n3. Ouvrir un PEA et y mettre un fonds qui suit le monde entier, avec peu de frais.\n4. Verser la même somme chaque mois, et ne pas vendre quand ça baisse.\nC’est l’ordre du parcours de MTM.",
    },
  ],
  example:
    "Tu places 100 € par mois pendant 20 ans. Tu as versé 100 × 12 × 20 = 24 000 €.\nÀ 1,7 % par an, tu arrives à environ 28 600 €.\nÀ 4 % par an, environ 36 500 €.\nÀ 7 % par an, environ 51 000 €.\nLes deux derniers taux sont des hypothèses : avec des actions, le résultat peut aussi être inférieur à ce que tu as versé.",
  remember: "Le livret protège, le fonds mondial fait grandir sur dix ans ou plus, le trading est un pari à garder petit.",
  questions: [
    q("Tu prévois d’acheter une voiture dans un an. Où garder cet argent ?", ["Dans un fonds d’actions, pour qu’il grandisse", "Sur un livret garanti", "Sur un compte de trading, avec prudence"], 1, "En un an, un fonds d’actions peut perdre un tiers de sa valeur. Le livret te garantit la somme le jour voulu."),
    q("On te propose 12 % par an « garantis ». Que penser ?", ["C’est le signe d’une arnaque", "C’est normal pour un placement long", "C’est possible avec un bon conseiller"], 0, "Un rendement élevé ne peut jamais être garanti. C’est le premier signal d’alerte."),
    q("Que se passe-t-il en général entre deux années d’un placement en actions ?", ["Il gagne à peu près la même chose chaque année", "Il ne baisse que si tu choisis mal", "Il peut passer de +30 % à une forte perte"], 2, "La moyenne cache des années très différentes. C’est pour cela qu’il faut du temps devant soi."),
  ],
  sources: pages(MSCI, MONTHLY, SCAMS, `${SP}/F2365`),
});

export const placements = ({ rules }: Live): Lesson => ({
  intro: "Il existe peu de grandes familles de placements. Chacune échange du risque contre du rendement, à sa façon.",
  sections: [
    {
      title: "Ce qui est garanti",
      text: `Les livrets réglementés : Livret A et LDDS à ${num(rules.livretA.rate)} %, LEP à ${num(rules.lep.rate)} % si tes revenus le permettent. Pas d’impôt, argent disponible, taux qui change une ou deux fois par an.\nLe fonds en euros d’une assurance-vie : l’assureur garantit ton capital, hors frais, et verse un intérêt chaque année. Il a rapporté 2,6 % en moyenne en 2025, avant prélèvements sociaux.`,
    },
    {
      title: "Prêter : les obligations",
      text: "Une obligation est un morceau de prêt à un État ou à une entreprise. Elle verse un intérêt fixé d’avance.\nElle n’est pas sans risque. Quand les taux montent, les nouvelles obligations rapportent plus, donc les anciennes perdent de la valeur. En 2022, un grand panier d’obligations de la zone euro a perdu 17 %.",
    },
    {
      title: "Posséder : les actions",
      text: "Une action est une part d’entreprise. Tu gagnes si l’entreprise grandit ou verse des dividendes, tu perds si elle va mal.\nUn fonds en réunit des centaines. Un ETF est un fonds coté en Bourse, qui suit le plus souvent un indice, comme celui des grandes entreprises du monde. Avec une seule part, tu en possèdes plus de mille.",
    },
    {
      title: "Le reste",
      text: "L’immobilier en parts, les SCPI : des loyers réguliers, mais environ 9 % de frais d’entrée et des parts parfois longues à revendre. Leur prix moyen a baissé trois années de suite, de 2023 à 2025.\nL’or ne verse aucun revenu. Il peut monter très vite, comme en 2025, ou chuter, comme en 2013.\nLes cryptomonnaies sont bien plus instables encore : elles ont leur place dans le cours sur les produits risqués.",
      table: {
        caption: "Rendements passés, et une mauvaise année",
        columns: ["", "Par an", "Mauvaise année"],
        rows: [
          ["Livret A", "1,4 % (2012-2025)", "Aucune perte"],
          ["Fonds en euros", "2,1 % (2012-2025)", "Aucune perte"],
          ["Obligations euro", "−0,1 % (2018-2025)", "−17 % (2022)"],
          ["SCPI", "3,3 % (10 ans)", "−0,4 % (2023)"],
          ["Actions monde", "5,7 % (2000-2025)", "−37 % (2008)"],
          ["Or", "Très variable", "−31 % (2013)"],
        ],
      },
    },
  ],
  example: "Tu achètes une obligation de 1 000 € qui verse 2,5 % : 1 000 × 2,5 % = 25 € par an.\nPeu après, les nouvelles obligations versent 4 %, soit 1 000 × 4 % = 40 €.\nPersonne ne veut payer la tienne 1 000 €. Si tu la vends, tu dois baisser son prix. Si tu la gardes jusqu’à la fin, tu récupères tes 1 000 €, sauf si l’emprunteur fait faillite.",
  remember: "Plus un placement peut rapporter, plus il peut baisser. Aucun n’échappe à cette règle.",
  questions: [
    q("Pourquoi un fonds d’obligations peut-il perdre de l’argent ?", ["Parce que les taux montent et que ses obligations valent moins", "Parce que les entreprises ne versent plus de dividendes", "Il ne le peut pas, les intérêts sont fixés d’avance"], 0, "L’intérêt est fixe, mais le prix de l’obligation bouge. C’est arrivé en 2022, avec une baisse de 17 %."),
    q("Qu’est-ce qu’un ETF Monde ?", ["Un compte ouvert dans une banque à l’étranger", "Un prêt accordé à plusieurs États du monde entier", "Un fonds qui suit un indice d’entreprises du monde"], 2, "Tu achètes une part, et le fonds détient pour toi les entreprises de l’indice."),
    q("Lequel de ces placements garantit le capital, hors frais ?", ["Une SCPI, grâce aux loyers", "Le fonds en euros d’une assurance-vie", "L’or, qui garde toujours sa valeur"], 1, "L’assureur s’engage sur le capital. Le prix des SCPI et de l’or peut baisser."),
  ],
  sources: pages(ACPR, ACPR_BEFORE, LIVRET_A, OPEF, BONDS, BOND_FUND, GOLD, MSCI, MONTHLY),
});

export const enveloppes = ({ rules, flat, social }: Live): Lesson => ({
  intro: "Une enveloppe est le compte dans lequel tu ranges tes placements. Elle ne décide pas de ce que tu gagnes, mais de l’impôt et des règles de sortie.",
  sections: [
    {
      title: "Le contenant et le contenu",
      text: "« Ouvrir un PEA » ne place pas encore ton argent : tu as une boîte vide. Il faut ensuite acheter un fonds dedans.\nLe même fonds peut se trouver dans un PEA, une assurance-vie ou un compte-titres. Il monte et descend pareil. Seuls l’impôt, les frais et les règles changent.",
    },
    {
      title: "Les quatre enveloppes pour investir",
      text: `PEA : actions européennes et certains fonds, dont des ETF Monde. 150 000 € de versements au plus, un seul par personne. Après cinq ans, tu ne paies que ${num(social)} % sur le gain. Avant, un retrait ferme le plan, sauf exceptions, et le gain est taxé à ${num(flat)} %.\nAssurance-vie : fonds en euros et fonds variés. L’argent n’est pas bloqué. Après huit ans, une partie des gains échappe à l’impôt chaque année : 4 600 € pour une personne seule. Les prélèvements sociaux restent dus.\nCompte-titres : tout y est permis, sans plafond. Le gain est en principe taxé à ${num(flat)} %.\nPER : pour la retraite. Les versements peuvent réduire ton impôt, mais l’argent est bloqué jusque-là, sauf cas prévus comme l’achat de ta résidence principale.`,
    },
    {
      title: "Ce qui est protégé, et contre quoi",
      text: "Si ta banque fait faillite, tes comptes sont couverts jusqu’à 100 000 €, et tes livrets réglementés jusqu’à 100 000 € de plus.\nTes titres t’appartiennent : ils ne disparaissent pas avec la banque. S’ils étaient introuvables, une garantie couvre jusqu’à 70 000 €.\nAucune garantie ne couvre une baisse de la Bourse.",
    },
    {
      title: "Par quoi commencer",
      text: `D’abord les livrets : jusqu’à ${num(rules.livretA.ceiling)} € pour le Livret A et ${num(rules.ldds.ceiling)} € pour le LDDS.\nEnsuite le PEA, pour les actions. Ouvre-le tôt, même avec quelques euros : ce sont les cinq ans depuis le premier versement qui comptent.\nL’assurance-vie complète bien, surtout pour un fonds en euros.`,
    },
  ],
  example: `Ton placement de 5 000 € vaut 7 000 €. Le gain est de 7 000 - 5 000 = 2 000 €. Tu retires tout.\nDans un PEA de plus de cinq ans : 2 000 × ${num(social)} % = ${num(20 * social)} € à payer.\nDans un compte-titres : 2 000 × ${num(flat)} % = ${num(20 * flat)} €.\nSi tu avais perdu de l’argent, tu n’aurais rien à payer. L’impôt ne porte que sur un gain.`,
  remember: "Choisis d’abord le placement, puis l’enveloppe qui le taxe le moins. Pour des actions sur plus de cinq ans, c’est souvent le PEA.",
  questions: [
    q("Tu viens d’ouvrir un PEA et d’y verser 500 €. Que se passe-t-il ?", ["Ils sont investis tout seuls dans la Bourse", "Ils rapportent le taux du Livret A en attendant ton choix", "Rien, tant que tu n’achètes pas un fonds"], 2, "Le PEA est une boîte. L’argent y dort jusqu’à ton premier achat, sauf si tu as choisi une gestion par la plateforme."),
    q("La Bourse baisse de 20 % et ton fonds aussi. Quelle garantie joue ?", ["Aucune", "Celle des titres, à 70 000 €", "Celle des dépôts, à 100 000 €"], 0, "Ces garanties protègent contre la faillite d’une banque, jamais contre une baisse des cours."),
    q("Pourquoi ouvrir un PEA même avec très peu d’argent ?", ["Pour recevoir une prime de l’État", "Pour faire démarrer le compteur des cinq ans", "Pour bloquer les frais au plus bas"], 1, "L’avantage fiscal dépend de l’âge du plan, compté depuis le premier versement."),
  ],
  sources: pages(`${SP}/F2385`, `${SP}/F22449`, `${SP}/F22414`, `${SP}/F34982`, `${SP}/F2365`, GUARANTEE),
});

export const rendements = (): Lesson => ({
  intro: "Voici ce qui s’est vraiment passé, année par année. Ces chiffres ne prédisent rien, mais ils montrent à quoi ressemble un placement en actions.",
  sections: [
    {
      title: "Quatorze années récentes",
      text: "La première colonne est l’indice MSCI World : plus de mille grandes entreprises de pays riches, surtout américaines. Il est en euros, dividendes réinvestis, avant frais et impôts. À côté, le Livret A et la hausse des prix.\nDouze années de hausse, deux de baisse : cette période a été exceptionnelle, environ 12,7 % par an. Ne compte pas sur un tel rythme.",
      years: { caption: "En % par an. La barre montre les actions monde.", columns: ["Actions monde", "Livret A", "Prix"], rows: Object.entries(PAST).map(([label, values]) => ({ label, values: [...values] })) },
    },
    {
      title: "Douze années pour rien",
      text: "Regarde maintenant les années juste avant. Une personne qui a tout placé au début de 2000 avait encore perdu environ 20 % à la fin de 2011, même avec les dividendes.\nSi on met les deux périodes bout à bout, de 2000 à 2025, on obtient environ 5,7 % par an. C’est une image plus honnête que l’une ou l’autre seule.",
      years: { caption: "Actions monde, en % par an", columns: ["Actions monde"], rows: Object.entries(LOST).map(([label, value]) => ({ label, values: [value] })) },
    },
    {
      title: "Quel chiffre garder en tête",
      text: "Sur 125 ans, de 1900 à 2024, les actions du monde ont rapporté environ 5,2 % par an en plus de la hausse des prix. Les obligations, 1,7 %.\nMTM prend 0 %, 4 % et 7 % par an dans ses projections. Ce sont des hypothèses raisonnables, pas des promesses.",
    },
    {
      title: "Méfie-toi des chiffres qu’on te montre",
      text: "Une publicité choisit souvent la meilleure période. Demande toujours : de quand à quand, avant ou après frais, avec ou sans dividendes ?\nLe CAC 40 affiché aux informations ne compte pas les dividendes. En 2024, il a perdu 2,2 % sans eux, et gagné près de 1 % avec.",
    },
  ],
  example: "Tu places 10 000 € au début de 2012 et tu n’y touches plus jusqu’à la fin de 2025.\nSur un Livret A : environ 12 100 €.\nDans un fonds en euros moyen : environ 13 400 €, avant prélèvements sociaux.\nDans l’indice mondial : environ 53 200 €, avant frais et impôts.\nPour garder le même pouvoir d’achat, il fallait environ 12 500 €.\nEn 2022, tu aurais vu la ligne en actions perdre 12,78 % : 10 000 × 12,78 % = 1 278 € pour chaque tranche de 10 000 €.",
  remember: "Une moyenne de 5 à 6 % par an est faite d’années à +30 % et d’années à −30 %. Presque aucune ne ressemble à la moyenne.",
  questions: [
    q("Les actions monde ont fait 12,7 % par an de 2012 à 2025. Que peux-tu en conclure ?", ["Il faut compter sur environ 12 % par an", "La période a été très bonne, et rien ne dit qu’elle se répétera", "La baisse va forcément suivre l’an prochain"], 1, "Les douze années d’avant ont fini en perte. Une période ne suffit pas pour prévoir la suivante."),
    q("De 2012 à 2025, qu’a fait le Livret A face à la hausse des prix ?", ["Il a presque suivi, avec une petite perte de pouvoir d’achat", "Il a rapporté deux fois plus que les prix", "Il a perdu une partie du capital"], 0, "1,4 % par an contre 1,6 % pour les prix. Le capital est resté intact, mais il achète un peu moins."),
    q("Une brochure affiche « +26 % en un an ». Quelle est la première question à poser ?", ["Combien de clients ont investi ?", "Qui dirige le fonds ?", "Qu’ont donné les autres années, après les frais ?"], 2, "Une seule bonne année ne dit presque rien. Regarde une longue période, frais déduits."),
  ],
  sources: pages(MSCI, MONTHLY, LIVRET_A, INSEE, ACPR, ACPR_BEFORE, CENTURY, CAC),
});

export const baisses = (): Lesson => ({
  intro: "Tu vivras des baisses. La question n’est pas de les éviter, mais de savoir à l’avance ce que tu feras.",
  sections: [
    {
      title: "Deux krachs en vrai",
      text: "Après l’été 2000, les actions du monde, en euros, ont perdu jusqu’à 56 %. Il a fallu treize ans et demi pour retrouver le sommet.\nAprès mai 2007, la baisse a atteint 49 %, et le retour a pris près de six ans.\nEn 2022, l’année a fini à −13 %. Dès la fin de 2023, la perte était effacée.\nPersonne ne sait, pendant la baisse, de quel cas il s’agit.",
    },
    {
      title: "Plus tu attends, moins tu as perdu",
      text: "Ce tableau compte toutes les périodes depuis fin 1969, pour une somme placée en une fois dans l’indice mondial.\nAucune période de quinze ans n’a fini en perte. Cela ne veut pas dire que c’est impossible : c’est une seule histoire, d’environ cinquante-cinq ans.",
      table: {
        caption: "Part des périodes qui ont fini en perte",
        columns: ["Durée", "En perte", "Pire résultat"],
        rows: [
          ["1 an", "1 sur 4", "−39 %"],
          ["5 ans", "1 sur 5", "−41 %"],
          ["10 ans", "1 sur 14", "−36 %"],
          ["15 ans", "0", "+26 %"],
        ],
      },
    },
    {
      title: "Le vrai danger, c’est de vendre en bas",
      text: "Tant que tu n’as pas vendu, la perte n’est pas définitive. Elle le devient quand tu sors, puis que tu attends « que ça aille mieux » pour revenir : le rebond se fait souvent sans toi.\nC’est vrai pour un fonds qui suit le monde entier. Une entreprise seule, elle, peut ne jamais remonter.",
    },
    {
      title: "Te préparer avant",
      text: "Garde ta réserve sur livrets : elle t’évite de vendre au pire moment pour payer une facture.\nN’investis pas l’argent dont tu as besoin avant cinq ans.\nÉcris à froid ce que tu feras si ton fonds perd 30 %. MTM te le propose dans ton parcours, et te ressort ta phrase ce jour-là.",
    },
  ],
  example: "Ton fonds passe de 10 000 € à 5 000 € : c’est une baisse de 5 000 ÷ 10 000 = 50 %.\nS’il remonte ensuite de 50 %, tu n’es qu’à 5 000 × 1,5 = 7 500 €.\nPour revenir à 10 000 €, il doit doubler : 5 000 × 2 = 10 000 €, soit +100 %.\nC’est pour cela que les grosses pertes mettent des années à s’effacer.",
  remember: "N’investis en actions que l’argent que tu peux laisser dix ans, et décide à froid de ne pas vendre pendant une baisse.",
  questions: [
    q("Ton fonds a perdu 20 %. Combien doit-il gagner pour revenir à son point de départ ?", ["20 %", "15 %", "25 %"], 2, "De 100, tu passes à 80. Pour revenir à 100, il faut gagner 20 sur 80, soit 25 %."),
    q("Ton fonds mondial perd 30 % et tu n’as pas besoin de cet argent avant douze ans. Qu’est-ce qui rend la perte définitive ?", ["Le vendre maintenant", "Continuer tes versements", "Ne pas regarder ton compte"], 0, "Vendre fixe la perte. Dans le passé, attendre a fini par payer sur de longues durées, sans que ce soit garanti."),
    q("Que disent les périodes passées de quinze ans ?", ["Qu’une perte est impossible après quinze ans", "Qu’aucune n’a fini en perte, sans garantie pour la suite", "Qu’une période sur quatre a fini en perte"], 1, "C’est un constat sur environ cinquante-cinq ans d’histoire, pas une loi."),
  ],
  sources: pages(MONTHLY, MSCI),
});

export const temps = (): Lesson => ({
  intro: "Le temps est ton meilleur allié, à deux conditions : laisser les gains travailler, et battre la hausse des prix.",
  sections: [
    {
      title: "Les intérêts composés",
      text: "Quand tu laisses tes gains placés, ils rapportent à leur tour. Au début, l’effet est presque invisible. Après vingt ou trente ans, il dépasse souvent ce que tu as versé.\nC’est pour cela que commencer tôt avec peu vaut souvent mieux que commencer tard avec beaucoup.",
      table: {
        caption: "100 € par mois, selon le rendement",
        columns: ["Durée", "Versé", "À 4 %", "À 7 %"],
        rows: [
          ["10 ans", "12 000 €", "14 700 €", "17 200 €"],
          ["20 ans", "24 000 €", "36 500 €", "51 000 €"],
          ["30 ans", "36 000 €", "68 800 €", "117 600 €"],
        ],
      },
    },
    {
      title: "L’inflation, la perte invisible",
      text: "Si les prix montent de 2 % par an et que ton argent ne rapporte rien, il achète chaque année un peu moins.\nEn 2022, les prix ont monté de 5,2 % et le Livret A a rapporté 1,4 % en moyenne. Ton solde montait, ton pouvoir d’achat baissait.\nLe rendement qui compte est celui qui reste une fois la hausse des prix retirée. On l’appelle le rendement réel.",
    },
    {
      title: "Verser un peu chaque mois",
      text: "Verser tous les mois te fait acheter parfois cher, parfois bon marché. Tu n’as pas à deviner le bon moment.\nAvec des versements mensuels dans l’indice mondial, 2 périodes de dix ans sur 41 ont fini en perte depuis 1976, avant frais. Sur vingt ans, aucune.",
    },
    {
      title: "Et si j’ai déjà une grosse somme ?",
      text: "Placer tout d’un coup a donné un meilleur résultat qu’étaler sur un an dans environ trois cas sur quatre, selon une étude américaine : les marchés montent plus souvent qu’ils ne baissent.\nÉtaler sur quelques mois coûte donc un peu en moyenne, mais évite le regret de tout placer la veille d’une chute. Les deux choix se défendent.",
    },
  ],
  example: "Tu places 1 000 € à 5 % par an.\nLa première année rapporte 1 000 × 5 % = 50 €. Tu as 1 050 €.\nLa deuxième rapporte 1 050 × 5 % = 52,50 €, parce que tes 50 € travaillent aussi.\nAprès vingt ans, tu as environ 2 650 €, sans avoir rien ajouté.\nSi les prix ont monté de 2 % par an, ces 2 650 € achètent ce que 1 780 € achètent aujourd’hui.",
  remember: "Commence tôt, verse régulièrement, et compare toujours ton gain à la hausse des prix.",
  questions: [
    q("Ton livret rapporte 2 % et les prix montent de 3 %. Que se passe-t-il ?", ["Ton argent achète un peu moins qu’avant", "Ton argent achète un peu plus qu’avant", "Rien, puisque le solde augmente"], 0, "Ton rendement réel est d’environ −1 %. Le solde monte, mais les prix montent plus vite."),
    q("À quoi sert un versement mensuel automatique ?", ["À acheter seulement quand les cours sont bas", "À garantir un gain au bout de dix ans", "À investir sans avoir à deviner le bon moment"], 2, "Tu achètes à tous les prix. Cela n’exclut pas une perte, mais évite de tout miser sur une seule date."),
    q("Pourquoi l’écart entre 4 % et 7 % se creuse-t-il autant en trente ans ?", ["Parce que les frais diminuent avec le temps", "Parce que les gains rapportent à leur tour", "Parce que l’impôt disparaît après trente ans"], 1, "C’est l’effet des intérêts composés : chaque gain s’ajoute à la somme qui travaille."),
  ],
  sources: pages(MONTHLY_PLANS, LUMP, INSEE, LIVRET_A),
});

export const frais = ({ social }: Live): Lesson => ({
  intro: "Les frais sont la seule chose que tu peux connaître à l’avance. Et ils se paient que tu gagnes ou que tu perdes.",
  sections: [
    {
      title: "Sur tout ton argent, pas sur tes gains",
      text: `Les frais annuels d’un fonds sont un pourcentage de la somme placée. Avec 0,5 % de frais sur 10 000 €, tu paies environ 50 € par an, même si le fonds a perdu 10 %.\nTu ne reçois pas de facture : ils sont retirés petit à petit de la valeur du fonds. Le rendement affiché d’un fonds les a déjà déduits.\nL’impôt fonctionne à l’inverse : il ne porte que sur un gain. Dans un PEA de plus de cinq ans, c’est ${num(social)} % du gain, au moment du retrait.`,
    },
    {
      title: "Les frais à repérer",
      text: "Frais courants du fonds : chaque année, sur tout.\nFrais d’achat ou de courtage : à chaque ordre.\nFrais d’entrée : un pourcentage retiré à chaque versement, fréquents dans les fonds vendus en agence.\nFrais de l’enveloppe : droits de garde d’un PEA, ou frais de gestion d’une assurance-vie, qui s’ajoutent à ceux du fonds.\nFrais de gestion pilotée : si quelqu’un choisit pour toi.",
    },
    {
      title: "Payer plus ne rapporte pas plus",
      text: "En 2025, un fonds d’actions mondiales géré par des professionnels coûtait en moyenne 1,94 % par an. Un fonds qui suit simplement un indice, 0,28 %.\nPourtant, sur dix ans, 98 % des fonds actions monde en euros gérés activement ont fait moins bien que leur indice, selon un relevé de mi-2025. Cela ne veut pas dire qu’ils ont perdu de l’argent, mais qu’ils ont gagné moins.",
      table: {
        caption: "10 000 € pendant 20 ans, à 6 % par an avant frais",
        columns: ["Frais par an", "Tu arrives à"],
        rows: [
          ["0,2 %", "30 900 €"],
          ["0,6 %", "28 600 €"],
          ["1,2 %", "25 500 €"],
          ["1,9 %", "22 300 €"],
        ],
      },
    },
  ],
  example: "Tu as 8 000 € dans un fonds à 1,9 % de frais : 8 000 × 1,9 % = 152 € par an.\nLe même montant dans un fonds à 0,2 % : 8 000 × 0,2 % = 16 €.\nL’écart est de 152 - 16 = 136 € par an.\nSi le marché baisse de 10 % cette année-là, tu paies encore à peu près ces frais, en plus de la baisse.",
  remember: "Les frais portent sur tout ton argent, chaque année, même quand tu perds. Un ETF en prend bien moins qu’un fonds géré.",
  questions: [
    q("Ton fonds a 1 % de frais par an et perd 15 % cette année. Paies-tu des frais ?", ["Non, ils ne portent que sur les gains", "Oui, ils portent sur la somme placée", "Oui, mais ils te sont rendus l’année suivante"], 1, "Les frais courants sont calculés sur l’encours. Ils sont dus les bonnes comme les mauvaises années."),
    q("Un fonds affiche +6 % l’an dernier et 1 % de frais courants. Combien a-t-il rapporté après ces frais ?", ["5 %", "7 %", "6 %"], 2, "La performance affichée d’un fonds est déjà calculée après ses frais courants. Il reste les frais d’achat, de l’enveloppe et l’impôt."),
    q("Que montre la comparaison sur dix ans des fonds monde gérés activement ?", ["Presque tous ont fait moins bien que leur indice", "La plupart ont battu leur indice", "Ils ont presque tous perdu de l’argent"], 0, "98 % ont fait moins bien. Beaucoup ont quand même gagné, mais moins qu’un simple fonds indiciel."),
  ],
  sources: pages(OPEF, SPIVA, `${SP}/F22449`),
});

export const fonds = (): Lesson => ({
  intro: "Tu n’as pas besoin de choisir la meilleure entreprise. Il te faut un fonds large, peu cher, et savoir reconnaître ce qu’il faut fuir.",
  sections: [
    {
      title: "Qui choisit quoi",
      text: "En gestion libre, tu choisis ton fonds, souvent une seule fois. La plateforme exécute tes achats.\nAvec un fonds proposé par la plateforme, elle te donne une courte liste et automatise les versements.\nEn gestion pilotée, un professionnel choisit et modifie pour toi, contre des frais plus élevés.\nDans les trois cas, le risque de perte est pour toi.",
    },
    {
      title: "Lire la fiche d’un ETF",
      text: "L’indice : « MSCI World » couvre les pays riches, « ACWI » ajoute des pays émergents. Plus il est large, moins tu dépends d’un pays.\nLe PEA : la fiche doit dire qu’il y est éligible.\nLes frais courants : autour de 0,2 % pour les ETF Monde que MTM compare.\nLa taille : un fonds de plusieurs centaines de millions d’euros risque moins d’être fermé.\nLes dividendes : « capitalisant » les réinvestit, « distribuant » te les verse.\nLe document d’informations clés, obligatoire, résume tout cela avec une note de risque de 1 à 7.",
    },
    {
      title: "Les erreurs de débutant",
      text: "Empiler cinq ETF qui contiennent les mêmes entreprises : un seul fonds mondial suffit pour commencer.\nAcheter ce qui vient de beaucoup monter.\nRegarder son compte tous les jours, puis agir sous le coup de l’émotion.\nS’arrêter de verser quand ça baisse.",
    },
    {
      title: "Reconnaître une arnaque",
      text: "Rendement élevé « garanti » ou « sans risque ».\nOn te presse : offre limitée, appel répété, message sur un réseau social.\nOn te demande un virement vers un compte à l’étranger, ou tes codes.\nAvant de verser, cherche le nom sur la liste noire d’ABE Info Service, tenue avec l’AMF et l’ACPR. Attention : un nom absent de la liste n’est pas forcément autorisé.",
    },
  ],
  example: "Tu hésites entre deux fonds mondiaux pour 5 000 €.\nLe fonds A prend 2 % à l’entrée : 5 000 × 2 % = 100 €, puis 1,8 % par an.\nLe fonds B, un ETF, n’a pas de frais d’entrée. L’achat coûte 5 €, puis 0,2 % par an.\nLa première année, A coûte 100 + 4 900 × 1,8 % = 188,20 €.\nB coûte 5 + 4 995 × 0,2 % = 14,99 €.\nIls visent les mêmes entreprises. A doit donc faire beaucoup mieux, rien que pour arriver au même point.",
  remember: "Un seul fonds mondial, éligible au PEA et à bas frais, suffit pour commencer. Ce qui promet beaucoup sans risque se fuit.",
  questions: [
    q("Que veut dire « ETF capitalisant » ?", ["Il garantit ton capital", "Il est réservé aux grosses sommes", "Il réinvestit les dividendes pour toi"], 2, "Le mot parle des dividendes, pas d’une garantie. Le fonds peut toujours baisser."),
    q("Tu as déjà un ETF Monde. On te conseille d’ajouter un ETF sur les grandes valeurs américaines. Qu’en penser ?", ["Il contient surtout des entreprises que tu as déjà", "Il divise ton risque par deux", "Il est obligatoire pour être bien réparti"], 0, "Les entreprises américaines dominent déjà un indice mondial. Tu renforcerais ce que tu as, sans mieux répartir."),
    q("Un site n’est pas sur la liste noire. Peux-tu lui faire confiance ?", ["Oui, il a été vérifié", "Non, la liste n’est jamais complète", "Oui, s’il promet moins de 10 %"], 1, "De nouveaux sites apparaissent sans cesse. Vérifie aussi que l’entreprise est autorisée."),
  ],
  sources: pages(MSCI, OPEF, SCAMS, BLACKLIST),
});
