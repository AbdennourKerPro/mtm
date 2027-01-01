import { ACTIVE } from "./active.ts";
import { type Live, num, pages, q } from "./basics.ts";
import type { Lesson } from "./lessons.ts";

/** Les cours sur le trading, écrits et relus à la main. Tarifs et produits des plateformes : lus le 1er janvier 2027. */
const SP = "https://www.service-public.gouv.fr/particuliers";
const STYLES = "https://www.ig.com/en/trading-strategies/the-complete-guide-to-trading-styles-211012";
const SEC = "https://www.sec.gov/about/reports-publications/investorpubsdaytipshtm";
const SPREAD = "https://euronext.com/en/media/12388/download";
const TAX = "https://www.toutsurmesfinances.com/bourse/a/taxe-sur-les-transactions-financieres";
const AMF_STUDY = "https://www.lafinancepourtous.com/2014/10/13/forex-attention-danger/";
const ESMA_CFD = "https://www.esma.europa.eu/node/84933";
const TURBOS = "https://www.esma.europa.eu/sites/default/files/2026-03/ESMA50-1949966494-4041_TRV_Risk_Monitor_1_2026.pdf";
const BRAZIL = "https://econpapers.repec.org/RePEc:fgv:eesptd:525";
const TAIWAN = "https://ideas.repec.org/a/eee/finmar/v18y2014icp1-24.html";
const INDIA = "https://www.sebi.gov.in/sebi_data/attachdocs/jul-2024/1721818619980.pdf";
const ABE = "https://www.abe-infoservice.fr/fr/epargne/autres-placements-risque";
const ABE_TRADING = `${ABE}/trading-en-ligne-forex-crypto-actifs-produits-derives-sur-crypto-actifs-cfd-de-quoi-parle-t`;
const ABE_CRYPTO = `${ABE}/investir-dans-les-crypto-actifs-attention-aux-risques`;
const ABE_ROBOTS = "https://www.abe-infoservice.fr/fr/actualites/lamf-met-en-garde-le-public-sur-des-offres-frauduleuses-dinvestissement-par-le-biais-de-robots-de";
const PROP = "https://www.fsma.be/en/warnings/fsma-warns-consumers-against-shadow-investment-game";
const SRD = "https://www.boursobank.com/aide-en-ligne/bourse/comment-ca-marche/investir-au-srd/question/caracteristiques-du-srd-26719";
const CRYPTO_TAX = "https://static.impots.gouv.fr/tdir/static/2026-03-30T16:36:08Z/aide/notices/notices2025/2086/notice2086.pdf";

export const styles = ({ purchase }: Live): Lesson => ({
  intro: "Trader, c’est revendre vite. Mais « vite » peut vouloir dire trente secondes ou trois mois, et cela change tout : ton temps, tes frais et tes chances.",
  sections: [
    {
      title: "Quatre styles, du plus rapide au plus lent",
      text: "Scalping : de très nombreux ordres, gardés quelques secondes ou minutes, pour des gains minuscules.\nDay trading : tu achètes et revends dans la journée. Le soir, tu n’as plus rien.\nSwing trading : tu gardes quelques jours à quelques semaines, pour profiter d’un mouvement.\nTrading de position : tu gardes des semaines ou des mois, sur une idée de fond.",
      table: {
        caption: "Ce que chaque style demande",
        columns: ["Style", "Durée", "Ton temps"],
        rows: [
          ["Scalping", "Secondes à minutes", "Devant l’écran, sans pause"],
          ["Day trading", "Heures", "Presque toute la séance"],
          ["Swing", "Jours à semaines", "Un moment par jour"],
          ["Position", "Semaines à mois", "Un moment par semaine"],
        ],
      },
    },
    {
      title: "Pourquoi la vitesse coûte cher",
      text: `Chaque aller-retour paie deux fois le courtage, plus l’écart entre le prix d’achat et le prix de vente. Cet écart est petit sur une grande valeur du CAC 40, environ 0,04 % en moyenne, et plus large ailleurs.\nPour une grande entreprise française gardée au moins une nuit, l’achat est aussi taxé à ${num(purchase)} %. Un aller-retour dans la même journée y échappe.\nPlus tu passes d’ordres, plus tu dois avoir raison, juste pour revenir à zéro.`,
    },
    {
      title: "Ce qui est réaliste à côté d’un emploi",
      text: "Le scalping et le day trading demandent de suivre les cours en direct, aux heures de la Bourse : 9 h à 17 h 30 à Paris. C’est un travail à temps plein, face à des professionnels mieux équipés.\nLe swing et la position se décident le soir, au calme, avec un cours de sortie fixé d’avance. Ils laissent le temps de réfléchir et coûtent moins en frais. Ils restent risqués.",
    },
    {
      title: "Ce que MTM te fait pratiquer",
      text: "La simulation utilise les cours de clôture, une fois par jour. Elle t’entraîne donc au swing et à la position.\nElle ne permet pas d’essayer le day trading : des résultats fictifs à la minute, sans vrais délais ni vrais écarts de prix, te donneraient une fausse confiance.",
    },
  ],
  example: `Tu trades 500 €, à 1 € par ordre. Un aller-retour coûte 2 × 1 = 2 €, soit 2 ÷ 500 = 0,4 %.\nEn day trading, un aller-retour par jour pendant 250 jours : 250 × 2 = 500 €. Tes frais mangent toute ta mise de départ.\nEn swing, deux par mois : 24 × 2 = 48 €, plus la taxe à l’achat, 24 × 500 × ${num(purchase)} % = ${num(120 * purchase)} €.\nEn position, quatre par an : 4 × 2 = 8 €, plus 4 × 500 × ${num(purchase)} % = ${num(20 * purchase)} € de taxe.`,
  remember: "Plus tu vas vite, plus les frais et le temps d’écran pèsent. À côté d’un emploi, seuls le swing et la position sont tenables.",
  questions: [
    q("Tu achètes lundi et prévois de revendre dans deux semaines. Quel est ce style ?", ["Du swing trading", "Du day trading", "Du scalping"], 0, "Quelques jours à quelques semaines : c’est du swing. En day trading, tout est revendu le soir même."),
    q("Pourquoi le day trading avec 500 € est-il si difficile ?", ["Parce que la loi l’interdit aux particuliers sous 1 000 €", "Parce que les frais pèsent lourd à chaque aller-retour", "Parce que les actions bougent trop peu"], 1, "À 1 € l’ordre, il faut gagner 0,4 % chaque jour rien que pour couvrir le courtage."),
    q("À quoi la simulation de MTM te prépare-t-elle ?", ["À trader à la minute, comme les professionnels", "À tous les styles de trading, de la même façon", "Aux positions gardées plusieurs jours ou plus"], 2, "Ses ordres passent une fois par jour, à la clôture. C’est le rythme du swing et de la position."),
  ],
  sources: pages(STYLES, SEC, SPREAD, TAX),
});

export const gains = (): Lesson => ({
  intro: "Sur les réseaux, on voit surtout ceux qui gagnent. Voici ce que montrent les études qui ont suivi tout le monde, perdants compris.",
  sections: [
    {
      title: "Ce que disent les études",
      text: "Elles portent sur des pays, des produits et des années différents, donc leurs chiffres ne se comparent pas au point près. Mais elles vont toutes dans le même sens : la plupart perdent.",
      table: {
        caption: "Part des particuliers qui ont perdu de l’argent",
        columns: ["Qui", "Perdants", "Détail"],
        rows: [
          ["France, Forex et CFD, 2009-2012", "89 %", "10 900 € de perte moyenne"],
          ["Europe, comptes de CFD, 2018", "74 à 89 %", "1 600 à 29 000 € de perte moyenne par client"],
          ["Allemagne, turbos, 2019-2023", "74 %", "6 358 € de perte moyenne"],
          ["Inde, actions dans la journée, 2022-2023", "71 %", "80 % au-delà de 500 opérations par an"],
          ["Brésil, contrats sur indice dans la journée", "97 %", "Parmi ceux restés au moins 300 jours"],
        ],
      },
    },
    {
      title: "S’entraîner suffit-il ?",
      text: "Pas dans l’étude brésilienne : les chercheurs n’ont vu aucun progrès avec le temps. Parmi ceux qui ont persévéré au moins 300 jours, 0,4 % gagnaient plus qu’un guichetier de banque.\nÀ Taïwan, sur quinze ans, moins de 1 % des day traders ont gagné de façon régulière après les frais.\nIl existe donc des gagnants réguliers. Ils sont très rares, et rien ne permet de savoir d’avance si tu en feras partie.",
    },
    {
      title: "Et sur quelques jours ou semaines ?",
      text: "Ces études portent surtout sur le day trading et les produits à levier. Aucune étude aussi solide n’a été trouvée sur le swing, donc MTM ne te donne pas de chiffre.\nOn sait en revanche que des ordres plus rares coûtent moins de frais, et que se passer de levier évite de tout perdre sur un seul mouvement.",
    },
    {
      title: "Comment lire une promesse de gain",
      text: "Une capture d’écran montre un jour, pas une année. Demande le résultat sur plusieurs années, frais et impôts compris, et compare-le à un simple fonds mondial.\nSi la personne vend une formation, c’est peut-être elle qui la fait vivre, pas le trading.\nDans MTM, ton bilan te compare toujours à ce fonds.",
    },
  ],
  example: "Tu gagnes 6 fois sur 10. Cela semble bien.\nTes gains sont de 10 € et tes pertes de 20 €, parce que tu revends trop tard quand ça baisse.\nSur dix opérations, tu gagnes 6 × 10 = 60 € et tu perds 4 × 20 = 80 €.\nTon résultat est de 60 - 80 = -20 €. Avec 2 € de frais par opération, soit 10 × 2 = 20 €, tu arrives à -20 - 20 = -40 €.\nAvoir souvent raison ne suffit pas : la taille des pertes compte autant.",
  remember: "La plupart des particuliers qui tradent perdent de l’argent. Garde cette activité petite, et vois-la comme un apprentissage payant.",
  questions: [
    q("Que montre l’étude brésilienne sur ceux qui ont persévéré 300 jours ?", ["Presque tous ont fini par gagner", "La moitié a fini par gagner", "Presque tous ont perdu"], 2, "97 % ont perdu, et les chercheurs n’ont pas vu de progrès avec le temps."),
    q("Tu gagnes 7 opérations sur 10. Es-tu forcément gagnant ?", ["Non, tout dépend de la taille des pertes et des frais", "Oui, puisque tu as raison bien plus d’une fois sur deux", "Oui, si tu passes assez d’ordres"], 0, "Trois grosses pertes peuvent effacer sept petits gains. Les frais s’y ajoutent."),
    q("Un influenceur montre un gain de 2 000 € en une journée. Que te manque-t-il ?", ["Le nom de l’action achetée et la plateforme utilisée", "Ses résultats sur plusieurs années, frais compris", "L’heure de ses ordres"], 1, "Un bon jour ne dit rien des autres. Seul le résultat complet compte."),
  ],
  sources: pages(AMF_STUDY, ESMA_CFD, TURBOS, INDIA, BRAZIL, TAIWAN),
});

export const levier = (): Lesson => ({
  intro: "Certains produits permettent de miser plus que ce que tu as, ou de gagner quand ça baisse. Ce sont eux qui font perdre le plus vite. Voici comment ils marchent, pour que tu saches les reconnaître.",
  sections: [
    {
      title: "L’effet de levier",
      text: "Avec un levier de 5, tu mises 100 € mais tu gagnes ou perds comme si tu avais placé 500 €. Une baisse de 20 % efface toute ta mise.\nEn Europe, le levier des CFD est limité pour les particuliers, et tu ne peux pas perdre plus que l’argent de ton compte de CFD. La plateforme peut en revanche fermer ta position au pire moment.",
      table: {
        caption: "Levier maximal des CFD pour un particulier",
        columns: ["Sur quoi", "Levier", "Baisse qui efface la mise"],
        rows: [
          ["Grandes devises", "30", "3,3 %"],
          ["Or, grands indices", "20", "5 %"],
          ["Actions", "5", "20 %"],
          ["Cryptomonnaies", "2", "50 %"],
        ],
      },
    },
    {
      title: "Les produits que tu croiseras",
      text: "CFD : un pari sur la variation d’un cours. Tu ne possèdes rien, et garder la position la nuit coûte des frais.\nForex : l’échange de devises, presque toujours avec levier.\nTurbos et warrants : des produits cotés à levier. Un turbo perd toute sa valeur ou presque s’il touche sa barrière.\nOptions : le droit d’acheter ou de vendre à un prix fixé, jusqu’à une date. Passé cette date, il peut ne rien valoir.\nSRD : acheter ou vendre à découvert des actions françaises en payant à la fin du mois, avec un levier jusqu’à 5.",
    },
    {
      title: "Gagner quand ça baisse : la vente à découvert",
      text: "Tu vends une action empruntée, puis tu la rachètes plus tard. Si le cours a baissé, tu gagnes.\nLe danger est à l’opposé d’un achat. Une action achetée ne peut pas perdre plus de 100 %. Une action vendue à découvert peut doubler ou tripler, et ta perte n’a alors pas de limite, sauf protection prévue par le produit.",
    },
    {
      title: "Les cryptomonnaies",
      text: "Elles s’échangent jour et nuit et peuvent perdre la moitié de leur valeur en quelques mois. Aucune garantie ne te protège.\nDepuis juillet 2026, une plateforme doit avoir un agrément européen pour te servir. L’AMF publie la liste de celles qui l’ont.\nLes ventes de l’année sont exonérées d’impôt si leur total ne dépasse pas 305 €. C’est le total des ventes qui compte, pas le gain.",
    },
    {
      title: "Ce qu’on essaiera de te vendre",
      text: "Des formations chères, des robots qui promettent 5 à 15 % par mois, des « comptes financés » où tu paies pour passer des épreuves, le fait de copier un autre trader.\nLes autorités alertent sur ces offres : certaines sont des arnaques, d’autres gagnent surtout grâce à tes frais d’inscription ou à tes ordres.\nEn France, les influenceurs n’ont pas le droit de promouvoir les options binaires ni le Forex.",
    },
  ],
  example: "Tu as 500 € et tu prends un levier de 5 sur une action : 500 × 5 = 2 500 € engagés.\nL’action monte de 4 % : 2 500 × 4 % = 100 €, soit 100 ÷ 500 = 20 % de gain.\nL’action baisse de 4 % : tu perds 100 €, soit 20 % de ta mise.\nElle baisse de 20 % : 2 500 × 20 % = 500 €. Il ne te reste rien, alors qu’un achat sans levier vaudrait encore 500 × 80 % = 400 €.",
  remember: "Le levier multiplie les pertes autant que les gains. MTM n’en utilise pas, et rien ne t’oblige à y toucher un jour.",
  questions: [
    q("Avec un levier de 5, quelle baisse efface ta mise ?", ["50 %", "20 %", "5 %"], 1, "20 % × 5 = 100 %. Une action peut baisser de 20 % en quelques jours."),
    q("Pourquoi la vente à découvert est-elle plus dangereuse qu’un achat ?", ["La perte possible n’a pas de limite", "Elle est réservée aux professionnels", "Le gain possible est toujours nul"], 0, "Un cours peut monter sans plafond. À l’achat, tu ne peux pas perdre plus que ta mise."),
    q("Un robot promet 8 % par mois. Que faire ?", ["L’essayer avec une petite somme", "Demander l’avis d’autres clients en ligne", "Passer ton chemin"], 2, "Un tel rendement régulier n’existe pas. L’AMF a alerté sur ces robots, et les avis en ligne peuvent être faux."),
  ],
  sources: pages(ESMA_CFD, TURBOS, ABE_TRADING, ABE_CRYPTO, ABE_ROBOTS, PROP, SRD, CRYPTO_TAX),
});

export const plateformes = ({ flat }: Live): Lesson => ({
  intro: "Toutes les plateformes ne permettent pas la même chose. Ce tableau décrit, il ne recommande rien : les tarifs et les offres changent, vérifie-les avant d’ouvrir un compte.",
  sections: [
    {
      title: "Dix plateformes côte à côte",
      text: "Le prix est celui d’un ordre de 500 € sur une action française, avec l’offre de base, hors taxe à l’achat. Un astérisque signale une information lue sur un site comparateur, pas chez la plateforme.",
      table: {
        caption: "Lu le 1er janvier 2027",
        columns: ["Plateforme", "Ordre de 500 €", "PEA", "Produits à levier"],
        rows: [
          ["BoursoBank", "1,99 €", "Oui", "SRD, turbos, warrants"],
          ["Bourse Direct", "0,99 €", "Oui", "SRD, turbos, CFD"],
          ["DEGIRO", "2 €", "Non*", "Options, turbos, découvert"],
          ["eToro", "1 $", "Non*", "CFD"],
          ["Fortuneo", "0 € puis 1,75 €", "Oui", "SRD, turbos, warrants"],
          ["Interactive Brokers", "1,25 à 3 €*", "Oui*", "CFD, options, découvert*"],
          ["Revolut", "1,25 €", "Non*", "Non vérifié"],
          ["Saxo", "Environ 2 €", "Oui", "CFD, options, turbos"],
          ["Trade Republic", "1 €*", "Oui*", "Turbos, warrants*"],
          ["XTB", "0 €", "Oui", "CFD"],
        ],
      },
    },
    {
      title: "Quel compte pour quel style",
      text: `Swing et position sur des actions : un PEA ou un compte-titres suffit, sur toutes ces plateformes ou presque. Dans un PEA, tu peux acheter et revendre sans payer d’impôt tant que tu ne retires rien.\nDay trading : rien ne l’empêche sur un compte-titres, mais il faut des cours en direct et des frais très bas.\nCFD, options, vente à découvert : jamais dans un PEA. Il faut un compte-titres ou un compte à part, après un questionnaire sur tes connaissances.\nGarde le PEA de ton plan à long terme à l’écart : tu n’as droit qu’à un seul, et ses versements sont plafonnés.`,
    },
    {
      title: "S’entraîner sans argent",
      text: "XTB propose un compte fictif de 30 jours, eToro un compte fictif en dollars, et Bourse Direct une démonstration pour les CFD.\nAttention : ces comptes servent aussi à te faire passer à l’argent réel, souvent sur des produits à levier. Chez ces plateformes, les CFD font perdre la majorité des comptes, d’après leurs propres avertissements.",
      table: {
        caption: "Comptes de CFD perdants, selon chaque plateforme",
        columns: ["Plateforme", "Perdants"],
        rows: [
          ["XTB", "79 %"],
          ["Bourse Direct", "72 %"],
          ["Saxo", "66 %"],
          ["eToro", "55 %"],
        ],
      },
    },
    {
      title: "Les impôts à prévoir",
      text: `Dans un compte-titres, le gain est en principe taxé à ${num(flat)} %. Les pertes se déduisent des gains du même type, l’année même puis pendant dix ans.\nUn compte ouvert à l’étranger se déclare chaque année, même vide : formulaire 3916. L’oubli peut coûter 1 500 € par compte. Demande à la plateforme où ton compte est tenu, et si elle envoie un récapitulatif fiscal.\nSi tu passes des ordres très souvent, demande aux impôts si ton activité reste occasionnelle : les règles peuvent changer.`,
    },
  ],
  example: `Dans l’année, tu gagnes 300 € sur une action et tu perds 120 € sur une autre, dans un compte-titres.\nGain imposable : 300 - 120 = 180 €.\nImpôt : 180 × ${num(flat)} % = ${num(1.8 * flat)} €.\nIl te reste 180 - ${num(1.8 * flat)} = ${num(180 - 1.8 * flat)} €.\nDans un PEA, sans retrait, tu ne paierais rien cette année-là.`,
  remember: `Pour débuter sur quelques jours ou semaines, des actions sans levier suffisent. MTM garde cette poche à ${num(ACTIVE.realShare[0]! * 100)} % de tes placements longs au départ.`,
  questions: [
    q("Tu veux garder des actions françaises deux ou trois semaines. De quoi as-tu besoin ?", ["D’un compte de CFD", "D’un simple compte-titres ou d’un PEA", "D’un compte avec levier"], 1, "Acheter et revendre des actions ne demande aucun produit compliqué."),
    q("Ton compte est tenu en Allemagne et il est vide. Que dois-tu faire ?", ["Le déclarer chaque année", "Rien tant qu’il est vide", "Le fermer avant décembre"], 0, "Un compte à l’étranger se déclare même sans argent. L’oubli peut coûter 1 500 €."),
    q("Une plateforme affiche « 79 % de comptes perdants ». Que veut dire ce chiffre ?", ["Que les actions proposées y montent plus rarement qu’ailleurs", "Que ses frais sont de 79 %", "Que la plupart de ses clients perdent sur les CFD"], 2, "Cet avertissement est obligatoire. Il porte sur les CFD, pas sur l’achat simple d’actions."),
  ],
  sources: pages(
    "https://www.boursobank.com/brochure-tarifaire/epargne-et-placements-financiers",
    "https://www.boursobank.com/bourse/cto-compte-titres-ordinaire",
    "https://www.boursedirect.fr/pdf/tarifs_bd.pdf",
    "https://www.boursedirect.fr/fr/cfd/tarifs",
    "https://www.degiro.fr/tarifs",
    "https://rankia.fr/degiro-pea/",
    "https://www.etoro.com/fr/trading/fees/",
    "https://www.etoro.com/fr/trading/demo-account/",
    "https://www.abcbourse.com/avis-etoro",
    "https://www.fortuneo.fr/faq/quels-sont-les-frais-de-courtage-pour-un-ordre-sur-une-action-francaise",
    "https://www.fortuneo.fr/bourse",
    "https://moneyradar.org/bourse/interactive-brokers/",
    "https://cdn.revolut.com/legal/terms/RSEUAB-ex-ante-costs-report-EEA-stocks-v3.2-FR.pdf",
    "https://signal-alpha.fr/pea-revolut/",
    "https://www.home.saxo/fr-fr/accounts/pea",
    "https://www.home.saxo/fr-fr/rates-and-conditions/srd/commissions",
    "https://www.home.saxo/fr-fr/accounts/compte-de-derives",
    "https://signal-alpha.fr/avis-trade-republic/",
    "https://xas-new-cdn.xtb.com/file/0104/60/9eed09f6-8ad0-4895-bb8f-93dc9d02029f/table-des-frais-et-commissions-052026.pdf",
    "https://www.xtb.com/fr/pea",
    "https://www.xtb.com/fr/formation/compte-dinvestissement-demo-comment-commencer",
    `${SP}/vosdroits/F21618`,
    `${SP}/vosdroits/F2385`,
    `${SP}/actualites/A18891`,
  ),
});
