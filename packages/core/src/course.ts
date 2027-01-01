import type { Lesson, Question } from "./lessons.ts";
import type { Fact, FactId } from "./rules.ts";

/** Les leçons du court terme, écrites et relues à la main. Seuls les chiffres fiscaux de la leçon 3 suivent les repères de la semaine. */
const WRITTEN_ON = "2026-12-27";
const FINANCE = "https://www.lafinancepourtous.com";
const ACTION = `${FINANCE}/pratique/placements/actions-3/qu-est-ce-qu-une-action/`;
const ORDERS = `${FINANCE}/pratique/placements/actions-3/actions-comment-les-acquerir/les-ordres-de-bourse/`;
const TRIGGER = "https://www.amf-france.org/fr/le-mediateur/journal-de-bord-du-mediateur/dossiers-du-mois/un-ordre-seuil-de-declenchement-ne-permet-pas-de-maitriser-le-prix-dexecution";
const RISK = `${FINANCE}/decryptages/finance-perso/epargne-et-placement/rendement-et-risque-des-placements-en-actions/`;
const DIVERSIFY = `${FINANCE}/pratique/placements/les-questions-clefs-avant-d-investir/le-parcours-de-linvestissement-de-long-terme/pourquoi-diversifier-en-actions/`;
const STUDY = "https://econpapers.repec.org/RePEc:bla:jfinan:v:55:y:2000:i:2:p:773-806";
const GAINS = "https://www.service-public.gouv.fr/particuliers/vosdroits/F21618";
const SAVINGS = "https://www.service-public.gouv.fr/particuliers/vosdroits/F2613";
const PEA = "https://www.service-public.gouv.fr/particuliers/vosdroits/F2385";
const TRADE_TAX = "https://bofip.impots.gouv.fr/bofip/7575-PGP.html/identifiant=BOI-TCA-FIN-10-30-20250528";
const TAX_SCOPE = "https://bofip.impots.gouv.fr/bofip/7570-PGP.html";

/** Relevés sur ces pages le jour où la leçon a été écrite. */
const READ: Partial<Record<FactId, { value: number; source: string }>> = {
  pfu: { value: 31.4, source: GAINS },
  prelevementsSociaux: { value: 18.6, source: SAVINGS },
  taxeAchat: { value: 0.4, source: TRADE_TAX },
};

const q = (question: string, choices: string[], answer: number, why: string): Question => ({ question, choices, answer, why });
const page = (url: string) => ({ url, readOn: WRITTEN_ON });
const num = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const eur = (v: number) => `${v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

const shares: Lesson = {
  intro: "Avant d’acheter une action, il faut savoir ce que tu possèdes vraiment et pourquoi son prix bouge. C’est la base de tout le reste.",
  sections: [
    {
      title: "Un petit morceau d’entreprise",
      text: "Une action est une part du capital d’une entreprise. Si elle est divisée en un million d’actions et que tu en as dix, tu possèdes un cent-millième de cette entreprise.\nCette part te donne en général le droit de voter en assemblée générale et de recevoir une partie des bénéfices, le dividende, quand l’entreprise décide d’en verser un. Rien ne l’y oblige : un dividende peut baisser ou disparaître.\nTu ne prêtes pas ton argent, tu deviens copropriétaire. Personne ne te doit donc le remboursement de ta mise. Si l’entreprise fait faillite, tu peux tout perdre, mais jamais plus que ce que tu as mis.",
    },
    {
      title: "Qui fixe le cours",
      text: "Quand tu achètes en Bourse, ton argent ne va pas à l’entreprise. Il va à un autre investisseur, qui te vend ses actions.\nLe cours est simplement le prix du dernier échange. Si beaucoup de monde veut acheter et que peu de monde veut vendre, les acheteurs doivent proposer plus, et le cours monte. Dans le cas contraire, il baisse.\nPersonne ne décide donc que l’action « vaut » 20 €. Ce prix est un accord provisoire entre des gens qui ne sont pas du même avis : l’un pense qu’il est temps de vendre, l’autre qu’il est temps d’acheter.",
    },
    {
      title: "Pourquoi une bonne nouvelle peut faire baisser",
      text: "Les investisseurs n’attendent pas les résultats pour se faire une idée. Ils achètent selon ce qu’ils imaginent pour les mois à venir. Le cours contient déjà ces attentes.\nCe qui le fait bouger, c’est donc la surprise : l’écart entre ce qui arrive et ce qui était attendu. Une entreprise peut annoncer un bénéfice en hausse et voir son action chuter, parce que le marché espérait mieux.\nQuand tu lis une bonne nouvelle dans le journal, elle est en général déjà dans le prix. L’acheter à ce moment-là ne te donne aucune avance.",
    },
  ],
  example:
    "Boréale, une entreprise inventée, a 1 000 000 d’actions qui cotent 20 €. Le marché l’estime donc à 20 000 000 €. Tu achètes 10 actions : 10 × 20 = 200 €.\nElle verse un dividende de 0,60 € par action : tu reçois 10 × 0,60 = 6 €.\nPuis elle annonce un bénéfice en hausse de 5 %. Les investisseurs attendaient 10 %. Le cours passe de 20 à 18 € : tes actions valent 10 × 18 = 180 €, soit 10 % de moins, malgré un bénéfice qui monte.",
  remember: "Un cours ne dit pas si une entreprise est bonne. Il dit ce que les acheteurs et les vendeurs attendent d’elle aujourd’hui.",
  questions: [
    q(
      "Tu achètes en Bourse dix actions d’une grande entreprise. Où va ton argent ?",
      ["À l’entreprise, qui peut l’investir dans ses projets", "À l’investisseur qui t’a vendu ses actions", "À la Bourse, qui le garde jusqu’à ta revente"],
      1,
      "En Bourse, les investisseurs s’échangent des actions qui existent déjà. L’entreprise ne reçoit de l’argent que lorsqu’elle en crée de nouvelles.",
    ),
    q(
      "Une entreprise annonce un bénéfice en hausse, et son action baisse de 8 %. Quelle est l’explication la plus probable ?",
      ["Les investisseurs s’attendaient à une hausse encore plus forte", "Le cours est faux et va forcément se corriger bientôt", "Un bénéfice en hausse fait toujours baisser une action"],
      0,
      "Le cours contenait déjà une attente. C’est l’écart avec cette attente qui le fait bouger, pas la nouvelle elle-même.",
    ),
    q(
      "Tu as mis 300 € dans une action et l’entreprise fait faillite. Que risques-tu ?",
      ["Rien, l’entreprise doit te rembourser ta mise", "De devoir payer une partie de ses dettes", "De perdre tes 300 €, mais pas davantage"],
      2,
      "Tu es copropriétaire, pas prêteur : ta mise peut disparaître. Mais un actionnaire ne paie pas les dettes de l’entreprise avec son propre argent.",
    ),
    q(
      "Une entreprise a versé un dividende chaque année depuis cinq ans. Que peux-tu en déduire pour l’an prochain ?",
      ["Il sera versé, car c’est un droit acquis", "Il est possible, mais l’entreprise peut le réduire", "Il sera plus élevé, puisque le temps passe"],
      1,
      "Un dividende se décide chaque année. L’habitude donne un indice, pas une garantie.",
    ),
    q(
      "Aujourd’hui, beaucoup plus de personnes veulent vendre une action que l’acheter. Que se passe-t-il ?",
      ["Le cours ne bouge pas tant que l’entreprise ne dit rien", "La Bourse impose un prix moyen aux deux camps", "Les vendeurs acceptent moins, et le cours baisse"],
      2,
      "Pour trouver un acheteur, les vendeurs doivent baisser leur prix. Le cours suit, même sans aucune nouvelle de l’entreprise.",
    ),
  ],
  sources: [page(ACTION), page(RISK)],
};

const orders: Lesson = {
  intro: "Un ordre est une consigne donnée à ton courtier. Bien le choisir t’évite de payer plus cher que prévu, ou de croire à tort que ta perte est bloquée.",
  sections: [
    {
      title: "L’ordre au marché : tout de suite, à n’importe quel prix",
      text: "Avec un ordre au marché, tu dis : « achète maintenant, au prix disponible ». Il passe en priorité, mais tu ne fixes aucune limite.\nSur une très grande entreprise, échangée sans arrêt, l’écart avec le cours affiché est souvent minuscule. Sur une petite valeur, ou juste après une annonce, il peut y avoir peu de vendeurs. Ton ordre prend alors les prix suivants, de plus en plus chers, jusqu’à être rempli.\nIl est donc rapide, mais il te laisse découvrir le prix après coup.",
    },
    {
      title: "L’ordre à cours limité : ton prix, ou rien",
      text: "Ici, tu fixes le prix maximal que tu acceptes de payer à l’achat, ou le prix minimal que tu acceptes à la vente. Tu n’auras jamais de mauvaise surprise sur le prix.\nLa contrepartie : si le cours n’atteint pas ta limite, l’ordre ne passe pas, ou seulement en partie. Ce n’est pas un échec. Tu avais décidé qu’au-dessus de ce prix, l’achat ne t’intéressait plus.\nPense à la durée de validité. Sans précision, un ordre ne vaut souvent que pour la journée. Dans la simulation de MTM, il attend 30 jours au plus.",
    },
    {
      title: "L’ordre à seuil : une sortie prévue, pas garantie",
      text: "Un ordre de vente à seuil de déclenchement dort tant que le cours reste au-dessus d’un niveau que tu choisis. S’il l’atteint, la vente part automatiquement. C’est un bon moyen de tenir une décision prise à froid.\nAttention : le seuil déclenche la vente, il ne garantit pas le prix. Si une mauvaise nouvelle tombe pendant la nuit, l’action peut ouvrir bien plus bas que ton seuil, et tu vends à ce prix-là.\nUne variante, la plage de déclenchement, ajoute un prix minimal. Tu évites de vendre trop bas, mais tu risques de ne pas vendre du tout.",
    },
    {
      title: "Ce que fait la simulation",
      text: "Dans MTM, un ordre au marché passe au cours de clôture suivant. Un ordre à cours limité passe à partir de la séance suivante, si le cours descend jusqu’à ta limite.\nTon cours de sortie fonctionne comme un seuil : s’il est touché pendant une séance, MTM vend. Si l’action ouvre déjà plus bas, il vend au prix d’ouverture, donc plus bas que prévu. C’est voulu : la simulation te montre aussi les mauvaises surprises.",
    },
  ],
  example:
    "Tu veux 20 actions de Lumen, une entreprise inventée, affichée à 50 €. Un vendeur en propose 12 à 50,10 €, un autre 8 à 50,30 €.\nAu marché, tu prends tout : 12 × 50,10 + 8 × 50,30 = 601,20 + 402,40 = 1 003,60 €, soit 50,18 € par action.\nAvec une limite à 50,10 €, tu n’en achètes que 12, pour 601,20 €. Les 8 autres attendent.\nTu détiens finalement tes 20 actions, avec un seuil à 46 €. Une mauvaise nouvelle tombe dans la nuit et l’action ouvre à 43 €. Tu vends à 43 €, pas à 46 € : 20 × 3 = 60 € de perte en plus de celle prévue.",
  remember: "Au marché, tu es sûr d’acheter mais pas du prix. À cours limité, tu es sûr du prix mais pas d’acheter. Un seuil limite la perte, sans la garantir.",
  questions: [
    q(
      "Tu veux acheter une petite valeur peu échangée, sans dépasser 12 €. Quel ordre correspond ?",
      ["Un ordre au marché, passé tôt le matin", "Un ordre à seuil de déclenchement à 12 €", "Un ordre à cours limité à 12 €"],
      2,
      "La limite est le seul de ces ordres qui interdit de payer plus de 12 €. En échange, il peut ne jamais passer.",
    ),
    q(
      "Ton action vaut 30 € et ton seuil de vente est à 27 €. Le lendemain, elle ouvre directement à 24 €. Que se passe-t-il ?",
      ["La vente part, autour de 24 €", "La vente part, à 27 € exactement", "Rien, car le cours n’est pas passé par 27 €"],
      0,
      "Le seuil est dépassé, donc la vente se déclenche, mais au prix disponible à ce moment-là. Il ne garantit pas 27 €.",
    ),
    q(
      "Ton achat à cours limité n’est pas passé et l’action est montée sans toi. Quelle est la bonne lecture ?",
      ["Il faut vite racheter au marché pour rattraper la hausse", "L’ordre a joué son rôle : ce prix ne te convenait pas", "Les ordres à cours limité ne servent à rien"],
      1,
      "Tu avais fixé ton prix à froid. Courir après la hausse revient à abandonner cette décision sous le coup du regret.",
    ),
    q(
      "Quel est le principal risque d’un ordre au marché ?",
      ["Qu’il soit annulé à la fin de la journée", "Qu’il passe après tous les autres ordres", "Qu’il s’exécute à un prix moins bon que prévu"],
      2,
      "Il est prioritaire, mais sans limite de prix. Moins l’action est échangée, plus l’écart peut être grand.",
    ),
    q(
      "Pourquoi MTM vend-il parfois plus bas que ton cours de sortie, même en simulation ?",
      ["Parce que l’action a ouvert sous ce cours", "Parce que MTM ajoute une pénalité", "Parce que les cours de clôture sont arrondis"],
      0,
      "Quand l’action ouvre déjà sous ton cours de sortie, le premier prix possible est celui de l’ouverture. C’est pareil avec de l’argent réel.",
    ),
  ],
  sources: [page(ORDERS), { url: TRIGGER, readOn: "2026-12-30" }],
};

function costs(facts: Fact[]): Lesson {
  const get = (id: "pfu" | "prelevementsSociaux" | "taxeAchat") => {
    const fact = facts.find((f) => f.id === id);
    return { value: fact?.value ?? READ[id]!.value, url: fact?.source ?? READ[id]!.source, readOn: fact?.readOn ?? WRITTEN_ON };
  };
  const [flat, social, trade] = [get("pfu"), get("prelevementsSociaux"), get("taxeAchat")];
  const pct = (v: number) => `${num(v)} %`;
  // 10 actions achetées 100 €, revendues 106 €, 1 € de frais par ordre.
  const tax = 10 * trade.value;
  const fees = 2 + tax;
  const due = (60 * flat.value) / 100;
  return {
    intro: "Chaque aller-retour, un achat puis une vente, a un coût, même quand tu as raison. Plus tu en fais, plus il faut gagner juste pour revenir à zéro.",
    sections: [
      {
        title: "Les frais que tu vois",
        text: "Ton courtier prend des frais à l’achat, puis de nouveau à la vente. C’est un montant fixe, un pourcentage, ou un mélange des deux.\nUn montant fixe pèse lourd sur les petits ordres : 2 € sur 100 €, c’est déjà 2 %, alors que sur 2 000 € c’est 0,1 %. Compare donc toujours les frais à la taille de ton ordre.\nRegarde aussi les frais d’inactivité et les droits de garde, que certains courtiers prélèvent même quand tu ne fais rien. Dans la simulation, MTM compte 1 € par ordre.",
      },
      {
        title: "La taxe à l’achat",
        text: `En France, l’achat d’actions de grandes entreprises est taxé à ${pct(trade.value)} du montant. Sont visées les sociétés qui ont leur siège en France et valent plus d’un milliard d’euros en Bourse. Tu la paies à l’achat, pas à la vente, que tu gagnes ou que tu perdes.\nCertaines grandes valeurs de la Bourse de Paris ont leur siège dans un autre pays et n’y sont pas soumises. Les parts de fonds, dont les ETF, ne le sont pas non plus.\nLa page officielle ne cite pas d’exception pour le PEA. La simulation ne compte pas cette taxe : garde-la en tête.`,
      },
      {
        title: "L’impôt sur les gains",
        text: `Sur un compte-titres ordinaire, le gain d’une vente est en principe imposé à ${pct(flat.value)}, prélèvements sociaux compris. Tu peux choisir le barème de l’impôt sur le revenu à la place. Une perte peut réduire tes gains de même nature de l’année, puis des dix années suivantes.\nDans un PEA, tu peux vendre et racheter sans impôt tant que l’argent reste dans le plan. Si tu retires après cinq ans, le gain n’est plus soumis à l’impôt sur le revenu, seulement aux prélèvements sociaux, ${pct(social.value)} aujourd’hui. Avant cinq ans, un retrait ferme le plan, sauf exceptions, et le gain est imposé.`,
      },
      {
        title: "Le coût que tu ne vois pas",
        text: "Il y a toujours un petit écart entre le meilleur prix d’achat et le meilleur prix de vente. Tu le paies sans qu’aucune ligne de facture ne l’indique, et il est plus large sur les valeurs peu échangées.\nAucun de ces coûts ne paraît énorme. C’est leur répétition qui compte : la même somme achetée et revendue chaque mois paie ces frais douze fois par an. Un fonds que tu gardes des années ne les paie qu’une fois. Ses frais annuels, eux, restent les mêmes.",
      },
    ],
    example: `Tu achètes 10 actions de Verdane, une entreprise inventée, à 100 € : 1 000 €. Tu paies 1 € de frais et ${pct(trade.value)} de taxe, soit ${eur(tax)}.\nTu les revends 106 € : 1 060 €, avec 1 € de frais. Ton gain de départ est de 60 €. Les frais et la taxe font 1 + ${num(tax)} + 1 = ${eur(fees)}. Il reste ${eur(60 - fees)}.\nSur un compte-titres, l’impôt sur 60 € de gain est de 60 × ${pct(flat.value)} = ${eur(due)}. Il te reste ${eur(60 - fees - due)}.\nEt si tu fais cet aller-retour chaque mois, les frais et la taxe seuls coûtent 12 × ${num(fees)} = ${eur(12 * fees)}, soit ${pct((12 * fees) / 10)} de tes 1 000 € en un an.`,
    remember: "Avant chaque ordre, demande-toi de combien le cours doit monter pour seulement rembourser les frais.",
    questions: [
      q(
        "Ton courtier prend 2 € par ordre. Pour quel montant ces frais pèsent-ils le plus ?",
        ["Un achat de 100 €", "Un achat de 1 000 €", "Le poids est le même dans les deux cas"],
        0,
        "2 € sur 100 €, c’est 2 %. Sur 1 000 €, c’est 0,2 %. Des frais fixes pénalisent les petits ordres.",
      ),
      q(
        "Quand paies-tu la taxe sur les achats d’actions de grandes entreprises françaises ?",
        ["À la vente, seulement si tu as gagné", "À l’achat et à la vente, à parts égales", "À l’achat, quel que soit le résultat ensuite"],
        2,
        "Elle porte sur l’achat. Tu l’as donc déjà payée avant de savoir si ton idée était bonne.",
      ),
      q(
        "Dans ton PEA, tu vends une action avec 200 € de gain et tu laisses l’argent dans le plan. Quel impôt paies-tu cette année sur ce gain ?",
        ["Le même que sur un compte-titres", "Aucun, tant que tu ne retires rien", "La moitié, car le plan est récent"],
        1,
        "Dans un PEA, l’impôt se pose au moment d’un retrait, pas à chaque vente.",
      ),
      q(
        "Deux personnes gagnent autant avant frais. L’une fait 4 allers-retours dans l’année, l’autre 60. Que peux-tu dire ?",
        ["La plus active gagne plus, car elle travaille davantage", "Les frais sont négligeables pour les deux", "La plus active finit avec moins, à cause des frais"],
        2,
        "À gain égal avant frais, chaque aller-retour supplémentaire retire un peu d’argent. C’est l’une des raisons pour lesquelles les plus actifs font souvent moins bien.",
      ),
      q(
        "Un aller-retour te coûte 6 € sur 1 000 € investis. De combien l’action doit-elle monter pour que tu ne perdes rien, avant impôt ?",
        ["De 0,6 %", "De 6 %", "De 0,06 %"],
        0,
        "6 divisé par 1 000 donne 0,006, soit 0,6 %. En dessous, tu perds de l’argent alors que le cours a monté.",
      ),
    ],
    sources: [...new Map([flat, social, trade, page(PEA), page(TAX_SCOPE)].map((s) => [s.url, { url: s.url, readOn: s.readOn }])).values()],
  };
}

const sizing: Lesson = {
  intro: "Tu ne contrôles pas le marché, mais tu contrôles ce que tu peux perdre sur chaque ordre. C’est la compétence la plus utile de ce parcours.",
  sections: [
    {
      title: "Commence par la sortie",
      text: "La plupart des débutants se demandent d’abord combien acheter. Pose-toi une autre question avant : à quel prix reconnaîtras-tu que ton idée était fausse ? C’est ton cours de sortie.\nChoisis-le pour une raison, pas au hasard : par exemple, sous le niveau que l’action n’a pas franchi ces derniers mois. S’il est trop proche du cours, un simple mouvement normal te fera sortir. S’il est trop loin, tu perdras beaucoup avant d’admettre ton erreur.\nFixe-le avant d’acheter, quand tu n’as encore rien à défendre.",
    },
    {
      title: "La taille se calcule",
      text: "Dans MTM, un ordre ne doit pas risquer plus de 1 % du portefeuille. Avec 10 000 €, cela fait 100 € au plus.\nRetire d’abord les frais d’achat et de vente. Puis divise ce qui reste par l’écart entre ton prix d’achat et ton cours de sortie. Le résultat est le nombre d’actions, arrondi vers le bas.\nUne deuxième règle s’ajoute : pas plus de 20 % du portefeuille sur un seul titre. Elle te protège quand le cours saute par-dessus ton cours de sortie. Si les deux règles donnent un nombre différent, prends le plus petit.",
    },
    {
      title: "Pourquoi 1 % seulement",
      text: "Parce que les séries de pertes arrivent, même avec une bonne méthode. Après dix pertes de suite à 1 %, il te reste environ 90 % du portefeuille. Après dix pertes à 10 %, il t’en reste environ 35 %.\nEt une perte se rattrape de plus en plus mal. Après une baisse de 10 %, il faut gagner 11 % pour revenir au départ. Après 20 %, il faut 25 %. Après 50 %, il faut doubler ce qu’il reste.\nLimiter chaque perte sert donc à rester en jeu assez longtemps pour apprendre.",
    },
    {
      title: "On ne l’abaisse jamais",
      text: "Une fois l’action achetée, tu peux remonter ton cours de sortie. Tu ne l’abaisses pas.\nL’abaisser revient à dire : « j’accepte maintenant de perdre plus que ce que j’avais jugé raisonnable ». Et tu le dis au pire moment, quand tu perds déjà. MTM te laisse le faire, mais compte l’ordre comme hors règles.",
    },
  ],
  example:
    "Ton portefeuille fictif vaut 10 000 €. Perte acceptée : 1 %, soit 100 €. Les frais prennent 2 €, il reste 100 - 2 = 98 €.\nTu veux acheter Castel, une entreprise inventée, à 50 €, avec une sortie à 46 €. Tu risques 50 - 46 = 4 € par action. 98 ÷ 4 = 24,5, donc 24 actions, pour 24 × 50 = 1 200 €. C’est 12 % du portefeuille : les deux règles sont tenues.\nAvec une sortie à 48 €, tu risques 2 € par action. 98 ÷ 2 = 49 actions, pour 49 × 50 = 2 450 €. C’est 24,5 % du portefeuille, trop. La limite de 20 % donne 2 000 ÷ 50 = 40 actions.",
  remember: "D’abord le cours de sortie, ensuite la perte acceptée, et seulement après le nombre d’actions.",
  questions: [
    q(
      "Tu acceptes de perdre 60 €. L’action vaut 30 € et ta sortie est à 27 €. Combien d’actions au plus, sans compter les frais ?",
      ["2 actions", "20 actions", "60 actions"],
      1,
      "Tu risques 3 € par action. 60 divisé par 3 donne 20 actions, soit 600 € investis pour 60 € de risque.",
    ),
    q(
      "Tu rapproches ton cours de sortie du prix d’achat, sans changer la perte acceptée. Que devient le nombre d’actions possible ?",
      ["Il augmente, donc la limite de 20 % devient importante", "Il diminue, car la sortie est plus prudente", "Il ne change pas, car la perte acceptée est la même"],
      0,
      "Moins tu risques par action, plus le calcul autorise d’actions. C’est là que la limite par titre évite de tout mettre au même endroit.",
    ),
    q(
      "Ton portefeuille perd 50 %. Quel gain faut-il pour revenir au point de départ ?",
      ["50 %", "75 %", "100 %"],
      2,
      "De 1 000 €, tu passes à 500 €. Pour retrouver 1 000 €, il faut doubler les 500 € restants.",
    ),
    q(
      "Ton action approche de ton cours de sortie. Tu crois toujours à ton idée. Que dit la méthode ?",
      ["Abaisser un peu la sortie pour lui laisser du temps", "Garder la sortie prévue et noter ce que tu ressens", "Racheter des actions pour baisser ton prix moyen"],
      1,
      "Tu avais choisi ce niveau à froid. L’abaisser ou racheter augmente le risque au moment où ton idée se passe mal.",
    ),
    q(
      "À quoi sert surtout la limite de 20 % par titre ?",
      ["À limiter les dégâts si le cours saute sous ta sortie", "À payer moins de frais sur chaque ordre", "À garantir que tu ne perdras jamais plus de 1 %"],
      0,
      "Un cours de sortie ne garantit pas le prix de vente. Si l’action ouvre 30 % plus bas, c’est la taille de ta position qui décide de la perte.",
    ),
  ],
  sources: [],
};

const charts: Lesson = {
  intro: "Notre cerveau voit des formes et des histoires partout, y compris dans le hasard. Cette leçon t’apprend à regarder une courbe sans lui faire dire plus qu’elle ne montre.",
  sections: [
    {
      title: "Ce qu’une courbe montre",
      text: "Une courbe raconte ce qui s’est passé : le chemin suivi, l’ampleur des mouvements, les plus hauts et les plus bas. C’est utile pour choisir un cours de sortie ou pour voir si une action bouge beaucoup.\nElle ne dit pas ce qui va se passer. Une action qui a monté six mois n’est pas « lancée », et une action qui a perdu 40 % n’est pas « en solde ». Elle peut perdre encore 40 %.\nSi ta raison d’acheter tient en « ça monte » ou « ça a trop baissé », tu n’as pas encore de raison.",
    },
    {
      title: "Trois pièges de lecture",
      text: "L’échelle : si l’axe va de 99 à 101 €, une variation de 1 € ressemble à une falaise. Regarde toujours les chiffres sur le côté.\nLa période : la même action peut sembler excellente sur trois mois et mauvaise sur cinq ans. Regarde plusieurs durées avant de conclure, et méfie-toi de celle qui te donne raison.\nLes euros : gagner 5 € sur une action à 20 € n’a rien à voir avec gagner 5 € sur une action à 500 €. Raisonne en pourcentage.",
    },
    {
      title: "Compare toujours",
      text: "Une hausse de 8 % semble belle. Mais si l’ensemble du marché a pris 12 %, ton choix t’a coûté 4 points par rapport à un simple fonds.\nC’est pour cette raison que MTM dessine deux lignes : ton portefeuille fictif et un fonds monde de référence. L’écart entre les deux est la seule partie qui vient de tes choix. Le reste vient du marché, qui a porté tout le monde.",
    },
    {
      title: "Le hasard fait de belles séries",
      text: "Imagine que chaque jour, une action monte ou baisse à pile ou face. La chance de monter cinq jours de suite est d’une sur 32. Cela paraît rare.\nMais si tu regardes 40 actions, tu en trouveras en moyenne un peu plus d’une dans ce cas chaque semaine, par pur hasard. Et c’est justement celle-là qu’on te montrera.\nQuand une série t’impressionne, demande-toi combien d’autres actions tu as regardées avant de la remarquer.",
    },
  ],
  example:
    "Deux entreprises inventées. Orme passe de 10 à 12 € : elle gagne 2 €, soit 2 ÷ 10 = 20 %. Tilia passe de 200 à 220 € : elle gagne 20 €, soit 20 ÷ 200 = 10 %. Tilia a gagné dix fois plus d’euros par action, mais deux fois moins en pourcentage.\nSur la même période, le fonds de référence a gagné 15 %. Orme a fait 5 points de mieux, Tilia 5 points de moins.\nAutre piège : une action baisse de 20 %, puis monte de 20 %. De 100 €, elle passe à 80 €, puis à 80 × 1,20 = 96 €. Elle n’est pas revenue à son point de départ.",
  remember: "Une courbe est un souvenir, pas une prévision. Regarde l’échelle, la durée et ce qu’a fait le marché pendant ce temps.",
  questions: [
    q(
      "Une action est passée de 80 à 40 €. Que peux-tu en conclure ?",
      ["Elle est bon marché, car elle valait le double", "Elle va remonter vers 80 €, son vrai prix", "Rien sur la suite : elle peut encore baisser"],
      2,
      "L’ancien cours n’est pas un prix normal vers lequel elle doit revenir. Il faut une raison tournée vers l’avenir, pas un souvenir.",
    ),
    q(
      "Ton portefeuille a gagné 6 % pendant que le fonds de référence gagnait 9 %. Quelle est la bonne lecture ?",
      ["Tes choix ont réussi, puisque tu as gagné", "Tes choix ont fait perdre 3 points face au fonds", "On ne peut pas comparer un portefeuille à un fonds"],
      1,
      "Le marché a porté tout le monde. Sans rien choisir, tu aurais eu 9 %. Un gain peut donc cacher de moins bons choix.",
    ),
    q(
      "Une courbe semble s’effondrer. Que vérifies-tu en premier ?",
      ["L’échelle et la période affichées", "Les commentaires d’autres investisseurs", "Le nombre de jours de baisse à la suite"],
      0,
      "Une échelle resserrée transforme une petite variation en chute spectaculaire. Lis les chiffres avant de réagir.",
    ),
    q(
      "Une action perd 50 %, puis gagne 50 %. Où en es-tu ?",
      ["Au point de départ", "À 25 % sous le point de départ", "À 25 % au-dessus du point de départ"],
      1,
      "De 100 €, tu passes à 50 €, puis à 75 €. Le gain s’applique à une somme devenue plus petite.",
    ),
    q(
      "On te montre une action qui a monté sept jours de suite, trouvée parmi des centaines. Qu’en penses-tu ?",
      ["Dans un si grand nombre, le hasard suffit à en produire", "Une telle série prouve que l’entreprise va bien", "Elle a plus de chances de baisser demain, pour compenser"],
      0,
      "Plus on regarde d’actions, plus on trouve de séries dues au hasard. Et le hasard ne cherche pas à compenser le lendemain.",
    ),
  ],
  sources: [page(RISK)],
};

const spreading: Lesson = {
  intro: "Avoir plusieurs titres rassure, mais ne protège que s’ils ne tombent pas tous pour la même raison. Tu vas apprendre à compter tes vrais paris.",
  sections: [
    {
      title: "Compter les raisons, pas les titres",
      text: "Diversifier, c’est réunir des placements qui évoluent différemment les uns des autres. Quand l’un souffre, les autres ne souffrent pas forcément, et l’ensemble bouge moins.\nDix banques, ce n’est donc pas dix paris. Si les taux ou la réglementation changent, elles réagiront presque toutes dans le même sens. On dit qu’elles sont corrélées.\nPour chaque titre, écris en quelques mots ce qui pourrait le faire chuter. Si la même phrase revient plusieurs fois, tu as un seul pari, en plus gros.",
    },
    {
      title: "Où se cachent les ressemblances",
      text: "Le secteur est la plus visible : luxe, banque, énergie, automobile. Mais il y en a d’autres.\nLe pays des clients compte plus que celui du siège. Deux entreprises françaises de secteurs différents peuvent dépendre toutes les deux des ventes en Asie.\nLes liens entre entreprises aussi : un constructeur et son fournisseur vont souvent mal en même temps. Enfin, des titres très à la mode peuvent chuter ensemble, simplement parce que les mêmes personnes les ont achetés et les revendent au même moment.",
    },
    {
      title: "Ce que diversifier n’empêche pas",
      text: "Répartir réduit le risque propre à une entreprise ou à un secteur : un scandale, un produit raté, une nouvelle loi. Cela ne supprime pas le risque du marché entier.\nQuand une crise fait peur à tout le monde, presque toutes les actions baissent en même temps, même les plus différentes. Seul l’argent que tu n’as pas mis en actions reste alors à l’abri.\nC’est pour cela que ta réserve sur livret passe avant tout, et que MTM plafonne ta poche court terme.",
    },
    {
      title: "Et le fonds monde ?",
      text: "Un fonds qui suit un indice mondial réunit d’un coup un très grand nombre d’entreprises, de nombreux secteurs et de plusieurs pays. Tu ne pourrais pas construire cela toi-même avec quelques centaines d’euros.\nC’est la raison pour laquelle il est au cœur de ton plan à long terme. Tes choix de titres, dans la poche court terme, viennent à côté, avec une petite somme. Ils ne le remplacent pas.",
    },
  ],
  example:
    "Deux portefeuilles fictifs de 10 000 €, avec cinq titres de 2 000 € chacun.\nLe premier contient cinq entreprises du luxe. Le secteur perd 25 % : 5 × 2 000 × 25 % = 2 500 € de perte, soit 25 % du portefeuille.\nLe second contient une entreprise du luxe et quatre d’autres secteurs, qui ne bougent pas ce jour-là. La perte est de 2 000 × 25 % = 500 €, soit 5 %.\nPuis une crise fait baisser toutes les actions de 20 %. Cette fois, les deux portefeuilles perdent 20 %. La diversification n’a rien pu faire.",
  remember: "Ne compte pas tes titres, compte les raisons différentes de perdre.",
  questions: [
    q(
      "Tu détiens quatre constructeurs automobiles et deux de leurs fournisseurs. Combien de paris as-tu vraiment ?",
      ["Six, puisqu’il y a six entreprises", "À peu près un seul : l’automobile", "Deux, les constructeurs et les fournisseurs"],
      1,
      "Si les ventes de voitures chutent, les six souffrent ensemble. Les fournisseurs dépendent des mêmes clients.",
    ),
    q(
      "Contre quoi une bonne diversification protège-t-elle le mieux ?",
      ["Contre une crise qui touche toutes les actions", "Contre la hausse des frais de ton courtier", "Contre un scandale dans une seule entreprise"],
      2,
      "Le problème d’une entreprise se dilue parmi les autres. Une crise générale, elle, touche presque tout en même temps.",
    ),
    q(
      "Deux entreprises françaises, l’une dans le luxe et l’autre dans les cosmétiques, vendent surtout en Asie. Qu’en penses-tu ?",
      ["Elles partagent un même risque, malgré deux secteurs", "Elles sont bien diversifiées, car leurs produits diffèrent", "Leur siège en France les protège de ce qui se passe ailleurs"],
      0,
      "Un ralentissement en Asie toucherait les deux. Regarde d’où viennent les ventes, pas seulement le secteur ou le siège.",
    ),
    q(
      "Tu possèdes déjà un fonds monde. Tu achètes en plus trois grandes entreprises américaines. Quel est l’effet ?",
      ["Tu diversifies davantage, car tu as plus de lignes", "Tu renforces un pari déjà présent dans le fonds", "Tu supprimes le risque du marché américain"],
      1,
      "Ces entreprises sont sans doute déjà dans ton fonds. Tu augmentes leur poids, donc ta dépendance à elles.",
    ),
    q(
      "Une crise fait chuter toutes les Bourses. Qu’est-ce qui protège ton budget des prochains mois ?",
      ["Avoir au moins vingt actions différentes", "Avoir des actions de plusieurs pays", "Avoir gardé ta réserve sur un livret"],
      2,
      "Dans une crise générale, les actions baissent souvent ensemble. L’argent sur un livret, lui, ne dépend pas de la Bourse.",
    ),
  ],
  sources: [page(DIVERSIFY), page(RISK)],
};

const biases: Lesson = {
  intro: "Les erreurs les plus chères viennent rarement d’un mauvais calcul. Elles viennent de réflexes que nous avons tous, et qu’on peut apprendre à repérer.",
  sections: [
    {
      title: "Trop bouger",
      text: "Deux chercheurs, Barber et Odean, ont étudié 66 465 foyers américains clients d’un même courtier, de 1991 à 1996. Ceux qui achetaient et vendaient le plus ont gagné 11,4 % par an. Le marché, lui, a gagné 17,9 %.\nLe foyer moyen a aussi fait moins bien que le marché, avec 16,4 %. Les auteurs l’expliquent par l’excès de confiance : on croit en savoir assez pour agir, et on paie des frais pour rien.\nCes chiffres sont anciens et viennent d’un seul courtier. Mais l’idée reste utile : agir souvent n’est pas un signe de compétence.",
    },
    {
      title: "Garder ses pertes, vendre ses gains",
      text: "Vendre une action qui a monté fait plaisir : on a eu raison. Vendre une action qui a baissé fait mal : il faut admettre l’erreur. Alors on encaisse vite les petits gains et on laisse grossir les pertes, en attendant de « revenir à zéro ».\nPourtant, le marché ne sait pas à quel prix tu as acheté. Ce prix ne compte que pour toi.\nPose-toi la question autrement : si tu avais cette somme en liquide aujourd’hui, achèterais-tu cette action à ce prix ? Si la réponse est non, pourquoi la gardes-tu ?",
    },
    {
      title: "Chercher ce qui donne raison",
      text: "Une fois l’action achetée, on lit surtout ce qui confirme notre choix. Les articles favorables semblent sérieux, les autres semblent mal informés.\nLes réseaux sociaux renforcent cet effet. Ils montrent des gains, rarement des pertes, et donnent l’impression que tout le monde s’enrichit sauf toi. Quand un titre est partout, beaucoup de monde l’a déjà acheté.\nLe remède : avant chaque achat, écris une raison sérieuse de ne pas le faire. Si tu n’en trouves aucune, tu n’as pas assez cherché.",
    },
    {
      title: "Décider à froid",
      text: "Tu ne supprimeras pas ces réflexes. Tu peux leur laisser moins de place, en décidant avant d’avoir de l’argent en jeu.\nC’est le rôle des règles de MTM : une raison écrite, un cours de sortie fixé d’avance, une taille calculée. Ajoutes-en une : après une perte qui t’énerve, attends le lendemain avant tout nouvel ordre. Vouloir « se refaire » tout de suite est l’un des réflexes les plus coûteux.",
    },
  ],
  example:
    "Deux personnes passent dix ordres chacune.\nLa première vend dès qu’elle gagne et attend quand elle perd. Résultat : 7 gains de 30 € et 3 pertes de 120 €. 7 × 30 - 3 × 120 = 210 - 360 = -150 €. Elle a eu raison 7 fois sur 10, et elle perd de l’argent.\nLa seconde coupe ses pertes à son cours de sortie et laisse courir ses gains. Résultat : 4 gains de 90 € et 6 pertes de 40 €. 4 × 90 - 6 × 40 = 360 - 240 = 120 €. Elle a eu tort 6 fois sur 10, et elle gagne.\nLe nombre de bonnes décisions compte moins que la taille des pertes.",
  remember: "Le marché ne sait pas à quel prix tu as acheté. Demande-toi toujours si tu achèterais encore aujourd’hui.",
  questions: [
    q(
      "Ton action a perdu 20 % et ta raison d’acheter n’est plus valable. Tu attends de « revenir à zéro » pour vendre. Quel est le problème ?",
      ["Ton prix d’achat ne dit rien de ce qu’elle fera ensuite", "Il faut toujours attendre au moins un an avant de vendre", "Aucun, une perte n’existe que si l’on vend"],
      0,
      "Ce prix n’a de sens que pour toi. Si tu ne rachèterais pas l’action aujourd’hui, la garder revient à faire un nouveau pari sans raison.",
    ),
    q(
      "Que montre l’étude de Barber et Odean sur les foyers qui échangeaient le plus ?",
      ["Ils ont gagné plus que les autres, grâce à leur pratique", "Ils ont tous fini par perdre de l’argent", "Ils ont gagné nettement moins que le marché"],
      2,
      "11,4 % par an contre 17,9 % pour le marché. Ils ont gagné de l’argent, mais beaucoup moins que s’ils n’avaient rien fait.",
    ),
    q(
      "Une personne a raison 8 fois sur 10. Est-elle sûre de gagner de l’argent ?",
      ["Oui, car elle se trompe rarement", "Non, deux grosses pertes peuvent tout effacer", "Oui, à condition de passer beaucoup d’ordres"],
      1,
      "Huit gains de 20 € font 160 €. Deux pertes de 100 € font 200 €. La taille des pertes compte autant que leur nombre.",
    ),
    q(
      "Tu veux acheter une action dont tout le monde parle en ligne. Quel est le meilleur réflexe ?",
      ["Écrire d’abord une raison sérieuse de ne pas l’acheter", "Acheter vite, avant que la hausse soit passée", "Lire d’autres messages favorables pour te rassurer"],
      0,
      "Chercher l’argument contraire corrige notre tendance à ne lire que ce qui nous arrange. S’il est solide, tu viens d’éviter une erreur.",
    ),
    q(
      "Tu viens de perdre sur un ordre et tu veux te rattraper tout de suite avec un ordre plus gros. Que fais-tu ?",
      ["Tu le passes, mais avec un cours de sortie très proche", "Tu le passes sur un autre titre, pour changer", "Tu attends le lendemain, et tu gardes la taille habituelle"],
      2,
      "L’envie de se refaire pousse à risquer plus au moment où l’on réfléchit le moins bien. Une nuit de recul ne coûte presque rien.",
    ),
  ],
  sources: [page(STUDY)],
};

const journal: Lesson = {
  intro: "Un ordre gagnant peut être une mauvaise décision, et un ordre perdant une bonne. Ton journal sert à faire la différence, et c’est lui que MTM regarde avant de parler d’argent réel.",
  sections: [
    {
      title: "Écris avant, pas après",
      text: "Après coup, on se souvient toujours d’avoir « senti venir » ce qui s’est passé. Une note écrite avant l’achat empêche cette réécriture.\nMTM te demande donc, pour chaque ordre, ta raison, la durée prévue et ton cours de sortie. Une bonne raison peut se vérifier : « je pense que ses ventes vont accélérer d’ici trois mois » se vérifie. « Je la sens bien » ne se vérifie pas.\nÀ la vente, note aussi pourquoi tu vends. L’écart entre la raison du départ et celle de la fin est souvent la meilleure leçon.",
    },
    {
      title: "Juge la décision, pas le résultat",
      text: "Quatre cas existent. Bonne méthode et gain : très bien. Bonne méthode et perte : cela arrive, il n’y a rien à corriger. Mauvaise méthode et perte : la leçon est claire.\nLe plus dangereux est le quatrième : mauvaise méthode et gain. Il donne envie de recommencer, en plus gros.\nPour chaque ordre terminé, demande-toi : la raison était-elle écrite ? La taille était-elle calculée ? La sortie a-t-elle été tenue ? Si oui, c’est un bon ordre, même perdant.",
    },
    {
      title: "Dix ordres ne prouvent rien",
      text: "Si tu jouais à pile ou face, tu aurais au moins 7 réussites sur 10 environ une fois sur six. Une belle série de dix ordres peut donc n’être que de la chance.\nC’est pourquoi MTM ne te demande pas de gagner de l’argent pour avancer. Il te demande 8 semaines de simulation, 10 ordres terminés et 9 ordres sur 10 dans les règles, avec une baisse maximale du portefeuille sous 15 %.\nCes conditions ne garantissent aucun gain futur. Elles montrent que tu sais limiter tes pertes.",
    },
    {
      title: "La question honnête",
      text: "Compare de temps en temps ton portefeuille fictif au fonds monde de référence, sur toute la période et pas seulement sur le bon mois. Compte aussi le temps que tu y passes.\nLa plupart des particuliers qui choisissent eux-mêmes leurs actions font moins bien qu’un fonds qui suit le marché. Si c’est ton cas, ce n’est pas un échec. Tu l’auras appris sans perdre un euro, et ton plan à long terme continue sans toi.",
    },
  ],
  example:
    "Deux ordres fictifs, sur deux entreprises inventées.\nSur Alba, tu as écrit ta raison et calculé la taille : 24 actions à 40 €, sortie à 36 €. L’action touche 36 €. Perte : 24 × 4 + 2 = 98 €, frais compris. C’est ce que tu avais prévu. Bon ordre, mauvais résultat.\nSur Brisk, tu as acheté 100 actions à 40 € sur un coup de tête, sans vraie raison, soit 4 000 € sur un portefeuille de 10 000 €. L’action monte à 42 €. Gain : 100 × 2 = 200 €, moins 2 € de frais. Mauvais ordre, bon résultat : le double de la limite par titre, et aucune idée de ce qu’il fallait surveiller.\nTon journal doit te faire recommencer le premier, pas le second.",
  remember: "Sur quelques ordres, le résultat parle surtout de chance. Ta méthode, elle, se juge dès le premier.",
  questions: [
    q(
      "Tu as respecté toutes tes règles et tu as perdu 80 €, comme prévu au pire. Que notes-tu ?",
      ["Un mauvais ordre, à ne plus refaire", "Un bon ordre, avec un résultat perdant", "Un ordre à oublier, car il ne t’apprend rien"],
      1,
      "La perte était prévue et limitée. Si la décision était bonne au départ, le résultat d’un seul ordre ne la rend pas mauvaise.",
    ),
    q(
      "Quelle raison d’acheter pourras-tu vérifier plus tard ?",
      ["« Cette entreprise a l’air solide et je l’aime bien »", "« Tout le monde en dit du bien en ce moment »", "« Je pense que ses ventes accéléreront d’ici trois mois »"],
      2,
      "Elle annonce un fait précis et une date. Tu sauras si tu avais raison, et pas seulement si le cours a monté.",
    ),
    q(
      "Après dix ordres, tu en as sept gagnants. Que peux-tu en conclure ?",
      ["Presque rien sur ton talent : la chance peut suffire", "Ta méthode fonctionne, tu peux augmenter les sommes", "Tu perdras les prochains, pour équilibrer"],
      0,
      "À pile ou face, cela arrive environ une fois sur six. Il faut beaucoup plus d’ordres pour séparer la chance de la méthode.",
    ),
    q(
      "Pourquoi un gain obtenu sans respecter ses règles est-il dangereux ?",
      ["Parce qu’il est plus imposé que les autres", "Parce qu’il donne envie de recommencer en plus gros", "Parce qu’il sera forcément suivi d’une perte"],
      1,
      "Il récompense une mauvaise habitude. Le jour où la chance tourne, la somme en jeu est souvent plus grande.",
    ),
    q(
      "Après un an, ton portefeuille fictif a gagné 4 % et le fonds monde 9 %. Quelle conclusion est honnête ?",
      ["Tu as gagné, donc passer à l’argent réel est logique", "Le fonds a eu de la chance, la comparaison ne compte pas", "Pour l’instant, le fonds a fait mieux, avec moins d’efforts"],
      2,
      "Le fonds est ce que tu aurais eu sans rien choisir. Le savoir avant de risquer de l’argent réel est justement le but de la simulation.",
    ),
  ],
  sources: [page(STUDY)],
};

/** Espaces insécables à la française : un montant ou un guillemet ne se retrouve jamais seul en début de ligne. */
const tidy = (s: string) => s.replace(/ (?=[€%?!:;»×÷=])/g, "\u00a0").replace(/« /g, "«\u00a0").replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u202f");
export const polish = (l: Lesson): Lesson => ({
  intro: tidy(l.intro),
  sections: l.sections.map((s) => ({
    ...s,
    title: tidy(s.title),
    text: tidy(s.text),
    ...(s.table && { table: { caption: tidy(s.table.caption), columns: s.table.columns.map(tidy), rows: s.table.rows.map((r) => r.map(tidy)) } }),
  })),
  example: tidy(l.example),
  remember: tidy(l.remember),
  questions: l.questions.map((x) => ({ question: tidy(x.question), choices: x.choices.map(tidy), answer: x.answer, why: tidy(x.why) })),
  sources: l.sources,
});

/** Les huit leçons, dans l'ordre de `LESSONS`. */
export const courseOf = (facts: Fact[]): Lesson[] => [shares, orders, costs(facts), sizing, charts, spreading, biases, journal].map(polish);
