import { type CourseId, isCourse } from "./courses.ts";
import { PLATFORM_NAMES, type PlatformId } from "./comparison.ts";
import { isDate } from "./events.ts";
import type { FlowView } from "./flows.ts";
import { currentStep, type Plan, type Reserves, type StepId } from "./plan.ts";
import type { Rules } from "./rules.ts";
import { bookPhrase, savingsLadder } from "./savings.ts";

/** Les gestes de chaque étape, dans l'ordre. Un seul est montré à la fois. */
export const PATH = {
  dettes: ["liste", "rembourser"],
  lep: ["droit", "demander", "lep"],
  reserve: ["ranger", "virement", "objectif"],
  pea: ["facon", "plateforme", "pieces", "ouvrir", "pea"],
  investir: ["fonds", "versement", "achat", "cap"],
} as const satisfies Record<StepId, readonly string[]>;
/** Le cours qui explique un geste, pour qui veut comprendre avant de choisir. */
export const GESTURE_COURSES: Partial<Record<GestureId, CourseId>> = { droit: "enveloppes", ranger: "placements", objectif: "placements", facon: "frais", plateforme: "enveloppes", fonds: "fonds", versement: "temps", achat: "rendements", cap: "baisses" };
export type GestureId = (typeof PATH)[StepId][number];

/** Le nom court d'une étape. */
export const STEP_NAMES: Record<StepId, string> = { dettes: "Dettes", lep: "LEP", reserve: "Réserve", pea: "PEA", investir: "Investir" };

/** Le nom court d'un geste : sentier et liens. */
export const GESTURE_NAMES: Record<GestureId, string> = {
  liste: "Liste des crédits",
  rembourser: "Remboursement",
  droit: "Ton droit",
  demander: "Demande",
  lep: "Ajout du LEP",
  ranger: "Où la ranger",
  virement: "Virement",
  objectif: "Objectif",
  facon: "Qui choisit",
  plateforme: "Plateforme",
  pieces: "Papiers",
  ouvrir: "Ouverture",
  pea: "Ajout du PEA",
  fonds: "Fonds",
  versement: "Jour du mois",
  achat: "Premier achat",
  cap: "Tenir le cap",
};
export const isGesture = (v: unknown): v is GestureId => typeof v === "string" && Object.hasOwn(GESTURE_NAMES, v);
export const gesturePath = (id: GestureId) => `/long-terme/geste/${id}`;
/** Le geste d'une adresse, ou null. */
export function gestureOf(path: string): GestureId | null {
  const id = path.match(/^\/long-terme\/geste\/([a-z]+)$/)?.[1];
  return isGesture(id) ? id : null;
}

/** Ce que MTM ne peut pas constater : la personne le coche. */
export const TICKS = ["liste", "demander", "ranger", "virement", "pieces"] as const satisfies readonly GestureId[];
export type Tick = (typeof TICKS)[number];
export const isTick = (id: GestureId): id is Tick => (TICKS as readonly string[]).includes(id);
/** Des choix à fixer : utiles même une fois l'étape franchie, et les premiers peuvent se préparer en avance. */
const DECISIONS: readonly GestureId[] = ["facon", "plateforme", "fonds", "versement"];

/** Les trois façons d'investir dans un PEA. Tarifs lus sur les pages officielles à la date indiquée. */
export const WAYS = {
  libre: {
    name: "Tu choisis ton fonds",
    who: "Toi, une seule fois : un fonds indiciel (ETF) qui suit les entreprises du monde entier.",
    work: "Un achat par mois, ou un achat programmé si ta plateforme le propose.",
    fees: "Autour de 0,2 % par an pour les fonds comparés par MTM, plus les frais d’achat de la plateforme.",
    sources: [],
    readOn: "2026-12-27",
  },
  maison: {
    name: "Un fonds de la plateforme, en automatique",
    who: "La plateforme propose quelques fonds, tu en prends un.",
    work: "Rien après la mise en place : l’argent est investi tout seul chaque mois.",
    fees: "0,59 % par an chez BoursoBank, sans frais d’achat, dès 10 € par mois.",
    sources: ["https://www.boursobank.com/bourse/plan-epargne"],
    readOn: "2026-12-30",
  },
  deleguee: {
    name: "Un gérant choisit pour toi",
    who: "Un professionnel, d’après ton profil de risque. Tu ne peux plus passer d’ordre toi-même sur cette partie.",
    work: "Rien, à part verser.",
    fees: "1,20 % par an chez BoursoBank, dès 100 €.",
    sources: ["https://www.boursobank.com/bourse/pea-plan-epargne-actions/gestion-profilee", "https://www.amf-france.org/fr/mon-intermediaire-me-propose-la-gestion-sous-mandat-de-quoi-sagit-il"],
    readOn: "2026-12-30",
  },
} as const;
export type Way = keyof typeof WAYS;

/** Ce que la personne a fixé et coché. Réglage synchronisé, sous la clé « parcours ». */
export interface Choices {
  done: Tick[];
  way: Way | null;
  platform: PlatformId | null;
  /** « Ouvrir un compte dans une autre banque te convient ? » Null : pas encore répondu. */
  newBank: boolean | null;
  /** « Tu veux que l’achat se fasse tout seul chaque mois ? » */
  auto: boolean | null;
  /** Code ISIN en gestion libre, sinon le nom du fonds ou du profil retenu. */
  fund: string | null;
  /** Jour du versement, de 1 à 28 pour exister tous les mois. */
  day: number | null;
  /** Premier versement sur le PEA, AAAA-MM-JJ. */
  openedOn: string | null;
  /** Jour où le journal a été comparé à un relevé de la plateforme. */
  statementOn: string | null;
  /** Étapes mises de côté, avec leur date de retour, AAAA-MM-JJ. Null : la personne la reprendra elle-même. */
  aside: Partial<Record<StepId, string | null>>;
  /** Cours libres lus jusqu'au bout. */
  courses: CourseId[];
  /** Ce que la personne se promet de faire en cas de forte baisse, avec ses mots. Ne part jamais chez Claude. */
  fall: string | null;
}
export const FUND_LIMIT = 80;
export const FALL_LIMIT = 200;
export const LAST_DAY = 28;

const asideOf = (body: unknown): Choices["aside"] => {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  return Object.fromEntries((Object.keys(PATH) as StepId[]).flatMap((id) => (Object.hasOwn(b, id) && (b[id] === null || isDate(b[id])) ? [[id, b[id]]] : [])));
};
/** Les étapes encore de côté ce jour-là : à sa date de retour, une étape reprend sa place toute seule. */
export const asideSteps = ({ aside }: Pick<Choices, "aside">, today: string): StepId[] =>
  (Object.keys(PATH) as StepId[]).filter((id) => aside[id] === null || (aside[id] !== undefined && aside[id] > today));

/** Une valeur illisible redevient « pas encore choisi », sans perdre les autres. */
export function pathChoices(body: unknown): Choices {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const known = <T extends object>(v: unknown, list: T) => (typeof v === "string" && Object.hasOwn(list, v) ? (v as keyof T) : null);
  return {
    done: TICKS.filter((t) => Array.isArray(b.done) && b.done.includes(t)),
    way: known(b.way, WAYS),
    platform: known(b.platform, PLATFORM_NAMES),
    newBank: typeof b.newBank === "boolean" ? b.newBank : null,
    auto: typeof b.auto === "boolean" ? b.auto : null,
    fund: typeof b.fund === "string" && b.fund.trim() ? b.fund.trim().slice(0, FUND_LIMIT) : null,
    day: Number.isInteger(b.day) && (b.day as number) >= 1 && (b.day as number) <= LAST_DAY ? (b.day as number) : null,
    openedOn: isDate(b.openedOn) ? b.openedOn : null,
    statementOn: isDate(b.statementOn) ? b.statementOn : null,
    aside: asideOf(b.aside),
    courses: Array.isArray(b.courses) ? [...new Set(b.courses.filter(isCourse))] : [],
    fall: typeof b.fall === "string" && b.fall.trim() ? b.fall.trim().slice(0, FALL_LIMIT) : null,
  };
}

export interface Gesture {
  id: GestureId;
  done: boolean;
  /** Vu par MTM sur les comptes, et pas seulement coché. */
  seen: boolean;
}
export interface PathStep {
  id: StepId;
  state: Plan["steps"][number]["state"];
  gestures: Gesture[];
}
export interface Path {
  steps: PathStep[];
  /** Null quand tout est fait et que le plan ne prévoit pas de placement, ou quand le reste est de côté. */
  current: { step: StepId; gesture: GestureId } | null;
  /** Choix à préparer pendant que la réserve se remplit. */
  ahead: GestureId[];
}

/** De l'argent mis de côté lors des deux derniers mois entièrement lus. */
function savesRegularly(flows: FlowView | null): boolean {
  if (!flows) return false;
  const last = flows.months.filter((m) => flows.complete.includes(m.month)).slice(-2);
  return last.length === 2 && last.every((m) => m.saved > 0);
}

/** Où en est la personne : l'ordre vient du plan, l'avancement de ses comptes, puis de ses cases. */
export function pathOf(plan: Plan, choices: Choices, reserves: Reserves, flows: FlowView | null): Path {
  const seen: Partial<Record<GestureId, boolean>> = {
    lep: reserves.hasLep,
    virement: savesRegularly(flows),
    objectif: plan.cushionMissing === 0,
    pea: reserves.hasPea,
    achat: reserves.invested > 0,
  };
  const set: Partial<Record<GestureId, boolean>> = {
    droit: plan.lep !== "à vérifier",
    facon: choices.way !== null,
    plateforme: choices.platform !== null,
    // Un PEA ouvert suppose des papiers acceptés.
    pieces: choices.openedOn !== null,
    ouvrir: choices.openedOn !== null,
    fonds: choices.fund !== null,
    versement: choices.day !== null,
  };
  const steps = plan.steps.map(({ id, state }): PathStep => ({
    id,
    state,
    gestures: PATH[id].map((g) => {
      const bySelf = seen[g] ?? false;
      const crossed = state === "fait" && !DECISIONS.includes(g) && g !== "cap";
      return { id: g, seen: bySelf, done: bySelf || crossed || (set[g] ?? false) || (isTick(g) && choices.done.includes(g)) };
    }),
  }));
  const now = currentStep(plan)?.id;
  const step = steps.find((s) => s.id === now);
  const gesture = step?.gestures.find((g) => !g.done);
  const waiting = gesture?.id === "objectif";
  const undecided = steps.flatMap((s) => s.gestures).filter((g) => !g.done && ["facon", "plateforme", "fonds"].includes(g.id));
  return { steps, current: step && gesture ? { step: step.id, gesture: gesture.id } : null, ahead: waiting ? undecided.map((g) => g.id) : [] };
}

/** Les gestes à venir de l'étape en cours, puis ceux à préparer : ce que Claude détaille à l'avance. */
export const nextGestures = (path: Path): GestureId[] =>
  [...(path.steps.find((s) => s.id === path.current?.step)?.gestures.flatMap((g) => (g.done ? [] : [g.id])) ?? []), ...path.ahead].slice(0, 5);

/** « Étape 3 sur 4, geste 2 sur 5 ». */
export function placeOf(path: Path, id: GestureId): string {
  const step = path.steps.findIndex((s) => s.gestures.some((g) => g.id === id));
  const list = path.steps[step]?.gestures ?? [];
  return `Étape ${step + 1} sur ${path.steps.length}, geste ${list.findIndex((g) => g.id === id) + 1} sur ${list.length}`;
}

export interface PathContext {
  plan: Plan;
  reserves: Reserves;
  rules: Rules;
  choices: Choices;
}
const rate = (v: number) => `${v.toLocaleString("fr-FR")} %`;

/** Le geste en mots simples. MTM guide avec ces seuls textes quand Claude n'a rien écrit. */
export function gestureText(id: GestureId, { plan, reserves, rules, choices }: PathContext, format: (v: number) => string): { title: string; text: string } {
  const payment = Math.min(plan.capacity, plan.cushionMissing);
  const ladder = savingsLadder(plan, reserves, rules);
  const book = bookPhrase(ladder);
  switch (id) {
    case "liste":
      return { title: "Liste tes crédits et leur taux", text: "Note chaque crédit à la consommation et chaque découvert : ce qu’il reste à payer, et son taux. Ces chiffres sont sur tes contrats ou dans l’application de ta banque." };
    case "rembourser":
      return { title: "Rembourse d’abord le plus cher", text: "Paie les mensualités de chaque crédit, puis mets tout ce qui te reste sur celui qui a le taux le plus haut. Un crédit cher coûte en général plus que ce qu’un placement rapporte." };
    case "droit":
      return { title: "Vérifie si tu as droit au LEP", text: `C’est un livret garanti qui rapporte ${rate(rules.lep.rate)}, contre ${rate(rules.livretA.rate)} pour le Livret A. Il est réservé aux revenus modestes : deux chiffres de ton avis d’imposition suffisent pour le savoir.` };
    case "demander":
      return { title: "Demande un LEP à ta banque", text: `${plan.lep === "éligible" ? "D’après ton revenu fiscal, tu y as droit. " : ""}Tu pourras y mettre jusqu’à ${format(rules.lep.ceiling)}. Demande-le dans l’application de ta banque ou à ton conseiller.` };
    case "lep":
      return { title: "Ajoute ton LEP dans MTM", text: "Dès que ton LEP est ouvert, ajoute-le ici avec son solde. MTM le comptera dans ta réserve." };
    case "ranger":
      return { title: "Range ta réserve sur des livrets", text: `${book ? `Le prochain euro va sur ${book}. ` : "Tes livrets garantis sont pleins. "}L’argent y est garanti et disponible à tout moment. Ta réserve ne va pas sur le PEA : il sert à investir en actions, dont la valeur peut baisser.` };
    case "virement":
      return payment > 0
        ? { title: `Programme ${format(payment)} par mois vers ${ladder.rungs.some((r) => r.open && r.envelope === ladder.next) ? `ton ${ladder.next}` : "ton livret"}`, text: "Dans l’application de ta banque, crée un virement automatique pour le lendemain de ta paie. L’argent part avant que tu puisses le dépenser." }
        : { title: "Dégage une somme à mettre de côté", text: `${plan.overspending ? "Tes dépenses dépassent tes revenus : équilibre d’abord ton mois." : "Il ne te reste rien en fin de mois pour l’instant."} Même 20 € libérés suffisent pour démarrer, avec un virement automatique le lendemain de ta paie.` };
    case "objectif":
      return {
        title: `Atteins ${format(plan.cushionTarget)} de réserve`,
        text: `C’est ${plan.cushionMonths} mois de dépenses, pour encaisser un coup dur sans vendre tes placements au mauvais moment. ${plan.cushionMissing === 0 ? "Ta réserve est complète." : `Il manque ${format(plan.cushionMissing)}${plan.monthsToCushion ? `, soit environ ${plan.monthsToCushion} mois en y mettant tout ce qui te reste` : ""}.`}`,
      };
    case "facon":
      return { title: "Décide qui choisit tes placements", text: "Dans un PEA, tu peux choisir ton fonds toi-même, prendre un fonds de la plateforme, ou laisser faire un gérant. Le plan de MTM repose sur la première façon. Tu pourras changer plus tard." };
    case "plateforme":
      return { title: "Choisis où ouvrir ton PEA", text: "On n’a droit qu’à un seul PEA. Réponds aux questions : MTM écarte ce qui ne va pas et trie le reste par frais. Puis fixe ta plateforme, il s’en souviendra. C’est toi qui choisis." };
    case "pieces":
      return { title: "Prépare tes papiers", text: "En général : une pièce d’identité, un justificatif de domicile récent, un RIB et ton numéro fiscal. La plateforme t’affiche sa liste exacte au début de la demande." };
    case "ouvrir":
      return { title: "Ouvre ton PEA et verse une petite somme", text: "Le compteur de cinq ans démarre au premier versement, même tout petit. L’ouverture se fait sur le site de la plateforme : MTM n’ouvre aucun compte et ne te demandera jamais tes identifiants." };
    case "pea":
      return { title: "Ajoute ton PEA dans MTM", text: "MTM ne peut pas lire un PEA tout seul. Ajoute-le ici une fois : MTM préparera ensuite chaque achat à noter et suivra sa valeur." };
    case "fonds":
      return choices.way === "maison" || choices.way === "deleguee"
        ? { title: choices.way === "maison" ? "Note le fonds que tu as pris" : "Note le profil que tu as pris", text: "Écris son nom tel que la plateforme l’affiche. Tu le retrouveras dans « Mes choix »." }
        : { title: "Choisis ton fonds monde", text: "Un seul fonds qui suit les entreprises du monde entier suffit pour ce plan. Tu le choisis une fois, puis tu achètes toujours le même. Sa valeur peut baisser de 30 % ou plus et mettre des années à remonter." };
    case "versement":
      return {
        title: "Fixe le jour de ton versement",
        text: plan.capacity > 0 ? `Ton plan prévoit ${format(plan.monthlyEquity)} par mois vers ton fonds${plan.monthlySafe > 0 ? ` et ${format(plan.monthlySafe)} vers un livret` : ""}. Choisis un jour juste après ta paie, toujours le même : tu n’as pas à deviner le bon moment.` : "Il ne te reste rien en fin de mois pour l’instant. Choisis quand même un jour juste après ta paie : il servira dès que tu pourras verser.",
      };
    case "achat":
      return { title: "Note ton premier achat", text: "Une fois l’achat passé sur ta plateforme, note-le ici. MTM remplit ce qu’il sait déjà, tu corriges d’après l’avis d’opéré que la plateforme t’envoie." };
    case "cap":
      return { title: "Tiens le cap, chaque mois", text: `Verse ${plan.monthlyEquity > 0 ? `${format(plan.monthlyEquity)} ` : ""}${choices.day ? `le ${choices.day === 1 ? "1er" : choices.day}` : "à date fixe"}, puis note ton achat. Quand la Bourse baisse, continue : le plan a été bâti en comptant de mauvaises années.` };
  }
}

/** Où en est la personne dans le parcours, pour l'assistant. Ses choix sont décrits par `describeDecisions`. */
export function describePath(path: Path, context: PathContext, format: (v: number) => string): string[] {
  const aside = path.steps.filter((s) => s.state === "de côté");
  const until = (id: StepId) => (context.choices.aside[id] ? `jusqu'au ${context.choices.aside[id]}` : "sans date de retour");
  const paused = aside.length > 0 ? [`Étapes que la personne a mises de côté, parce qu'elle ne peut pas s'en occuper pour l'instant : ${aside.map((s) => `${STEP_NAMES[s.id]} (${until(s.id)})`).join(", ")}. MTM continue avec la suite.`] : [];
  if (!path.current) return [paused.length > 0 ? "Parcours à long terme : aucun geste en cours, le reste attend une étape mise de côté." : "Parcours à long terme : toutes les étapes sont faites.", ...paused];
  const { step, gesture } = path.current;
  const { title, text } = gestureText(gesture, context, format);
  return [
    `Parcours à long terme. ${placeOf(path, gesture)}, celui que MTM montre maintenant : « ${title} » [[${gesturePath(gesture)}]]. ${text}`,
    "Gestes de cette étape :",
    ...path.steps.find((s) => s.id === step)!.gestures.map((g) => `- ${GESTURE_NAMES[g.id]} : ${g.done ? "fait" : g.id === gesture ? "en cours" : "ensuite"}`),
    ...paused,
  ];
}
