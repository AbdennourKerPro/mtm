import { Decimal } from "decimal.js";
import { ACTIVE, canGoReal, type Closes, exitOn, LESSONS, lessonPassed, parisClock, type Progress, trackedAssets, type Trade, tradeResult } from "./active.ts";
import { type News, recentChanges, weekOf } from "./advice.ts";
import { BANK_DEVICE, type BankConnection } from "./bank.ts";
import { activeOperations, type LedgerEvent } from "./events.ts";
import { cycleStart, type FlowView, investedStreak, monthlyGesture, type MonthReview, pendingTransfers, savedSince } from "./flows.ts";
import { betterCash } from "./cash.ts";
import { type Comparison, PLATFORM_NAMES } from "./comparison.ts";
import { idleCash } from "./indicators.ts";
import type { Journey } from "./journey.ts";
import { KEY_REFUSED, REFERENCE, securityName } from "./market.ts";
import { fallOf, type Highs, monthCard, monthDue, RHYTHM, splitAdvice, yearReview } from "./monthly.ts";
import { type Choices, PATH, STEP_NAMES } from "./path.ts";
import { isAside, type Plan, type Profile, type StepId } from "./plan.ts";
import { type Account, computePortfolio, inEuros, isReserve, isSavings, type Portfolio, sumTotals } from "./portfolio.ts";
import { addMonths, BAD_YEAR, splitOf } from "./projection.ts";
import { daysBetween, type Fact, FACTS, type FactId, type Rules } from "./rules.ts";
import { savingsLadder } from "./savings.ts";
import { reservesOf } from "./situation.ts";
import { fiveYears, isManual, statementDue, unknownTransfer, type Values, valueDue, waitingTransfer } from "./tracking.ts";

/**
 * Ce que MTM remarque tout seul. Tout est calculé et rédigé ici, sans Claude :
 * un signal est un fait daté, avec une clé stable. Le même fait donne toujours la même clé.
 */
export type SignalKind = "etape" | "reserve" | "taux" | "dort" | "conseils" | "accord" | "muette" | "pointage" | "lecon" | "paie" | "geste" | "retard" | "profil" | "regulier" | "frais" | "creux" | "virement" | "bilan" | "versement" | "oubli" | "ecart" | "pea" | "plafond" | "lep" | "date" | "ordre" | "cloture" | "caduc" | "niveau" | "cours" | "achat" | "destination" | "releve" | "valeur" | "mois" | "annee" | "baisse" | "reprise" | "offre";
/** `action` : un geste est utile. `urgent` : MTM ne peut plus travailler sans ce geste. */
export type Urgency = "info" | "action" | "urgent";
export interface Signal {
  key: string;
  kind: SignalKind;
  /** Jour du fait, AAAA-MM-JJ. */
  day: string;
  urgency: Urgency;
  /** Constaté sur les comptes, et non déclaré. */
  verified: boolean;
  /** Montants, noms et dates du gabarit. */
  data: Record<string, string | number>;
}
export interface StoredSignal extends Signal {
  createdAt: string;
  readAt: string | null;
}

/** L'état du moment, tel que le serveur le connaît. */
export interface Watched {
  today: string;
  /** Comptes suivis. */
  accounts: Account[];
  events: LedgerEvent[];
  profile: Profile | null;
  plan: Plan | null;
  rules: Rules;
  facts: Fact[];
  /** Nouveautés et dates publiques de la semaine. */
  news: News[];
  /** Tarifs et taux relevés chez les plateformes. */
  comparison: Comparison | null;
  /** Jour de rédaction des derniers conseils. */
  advisedOn: string | null;
  /** Ils contiennent un bilan des ordres fictifs. */
  tradesReviewed: boolean;
  banks: BankConnection[];
  progress: Progress | null;
  /** Dernier jour où le parcours court terme a avancé. */
  progressOn: string | null;
  trades: Trade[];
  journey: Journey | null;
  /** Les cours de la simulation, et ce qui a empêché de les lire. */
  /** `held` : clôtures des titres réellement détenus, par titre du journal. */
  market: { closes: Closes; error: string | null; held?: Closes; unpriced?: string[]; highs?: Highs };
  /** Choix du parcours à long terme. */
  choices: Choices | null;
  /** Valeurs saisies à la main, déjà comprises dans `held`. */
  values: Values;
  /** Ce que les mouvements disent, si la personne a accepté leur lecture. */
  flows: FlowView | null;
  review: (MonthReview & { writtenOn: string }) | null;
}

export const WATCH = {
  /** En euros : en dessous, déplacer l'argent ne change presque rien. */
  idle: 500,
  /** Jours avant la fin d'un accord bancaire où MTM prévient. */
  consent: [0, 3, 14],
  silentDays: 2,
  manualDays: 35,
  lessonDays: 7,
  lessonReminders: 3,
  /** Jours après la paie où le geste du mois est proposé. */
  payDays: 5,
  /** Jours après la date habituelle avant de dire que la paie manque. */
  lateDays: 5,
  /** Part du montant prévu à partir de laquelle le geste du mois est fait. */
  gestureShare: 0.8,
  /** Dépenses observées au-delà des dépenses déclarées. */
  overspending: 1.15,
  /** En euros par mois : en dessous, un nouveau prélèvement ne change presque rien. */
  regular: 10,
  /** Points d'écart entre la répartition visée et la vraie. */
  split: 10,
  /** Part d'un plafond de livret à partir de laquelle MTM prévient. */
  ceiling: 0.9,
  /** Jours avant et après les cinq ans d'un PEA. */
  peaDays: 30,
  /** Jours avant une date publique. */
  newsDays: 3,
  /** Jours depuis le dernier versement vers les placements avant de le rappeler. */
  investDays: 36,
  /** Un ordre fictif plus ancien n'est plus une nouvelle. */
  tradeDays: 14,
  /** Jours où le retour d'une étape mise de côté reste une nouvelle. */
  returnDays: 14,
  /** Jours sans cours avant de le dire : un long week-end de Bourse fermée en compte cinq. */
  priceDays: 5,
} as const;
const PALIERS = [75, 50, 25] as const;

/** Tout ce qui est vrai maintenant. `known` : les clés déjà enregistrées. */
export function watch(s: Watched, known: ReadonlySet<string> = new Set()): Signal[] {
  const out: Signal[] = [];
  const add = (kind: SignalKind, id: string, urgency: Urgency, data: Signal["data"] = {}, more: Partial<Signal> = {}) =>
    out.push({ key: `${kind}:${id}`, kind, day: s.today, urgency, verified: false, data, ...more });
  const month = s.today.slice(0, 7);
  const portfolio = computePortfolio(s.events, s.market.held);
  const cash = (keep: (a: Account) => boolean) => sumTotals(s.accounts.filter(keep).flatMap((a) => portfolio.accounts.get(a.id) ?? [])).cash;

  for (const step of s.plan?.steps ?? []) if (step.state === "fait") add("etape", step.id, "info", { step: step.id }, { verified: true });

  if (s.plan && s.plan.cushionTarget > 0 && s.plan.cushionMissing > 0) {
    const share = (100 * (s.plan.cushionTarget - s.plan.cushionMissing)) / s.plan.cushionTarget;
    const reached = PALIERS.find((p) => share >= p);
    // Seul le plus haut palier atteint compte. Redescendre n'en annonce pas un plus bas.
    const higher = PALIERS.some((p) => p > (reached ?? 100) && known.has(`reserve:${p}`)) || known.has("etape:reserve");
    if (reached && !higher) add("reserve", String(reached), "info", { share: reached, missing: s.plan.cushionMissing }, { verified: true });
  }

  for (const f of recentChanges(s.facts, s.today))
    add("taux", `${f.id}:${f.changedOn}`, "info", { fact: f.id, value: f.value, previous: f.previous, source: f.source, readOn: f.readOn }, { day: f.changedOn });

  if (s.profile && s.profile.expenses > 0 && !s.profile.costlyDebt) {
    const { idle, yearlyInterest } = idleCash(cash((a) => a.envelope === "Compte courant" && inEuros(a)), cash((a) => a.envelope === "Livret A"), s.profile.expenses, s.rules);
    const hasSavings = s.accounts.some((a) => isSavings(a.envelope));
    // Juste après la paie, le compte est plein : c'est le geste du mois qui compte.
    const paid = s.flows?.pay && daysBetween(s.flows.pay.last, s.today) <= WATCH.payDays;
    if (!paid && hasSavings && idle.gte(WATCH.idle) && yearlyInterest.gt(0))
      add("dort", month, "action", { amount: idle.toDecimalPlaces(0, Decimal.ROUND_DOWN).toNumber(), interest: yearlyInterest.toDecimalPlaces(0).toNumber() }, { verified: true });
  }

  watchDates(s, portfolio, add);
  watchPea(s, portfolio, add);

  if (s.advisedOn) add("conseils", weekOf(s.advisedOn), "info", s.tradesReviewed ? { review: 1 } : {}, { day: s.advisedOn });

  for (const b of s.banks) {
    const end = parisClock(b.validUntil).day;
    const left = b.error === "expiré" ? 0 : Math.max(0, daysBetween(s.today, end));
    const alert = WATCH.consent.find((d) => left <= d);
    if (alert !== undefined) add("accord", `${b.bank}:${end}:${alert}`, alert === 0 ? "urgent" : "action", { bank: b.bank, until: end, left });
    // Un accord fini explique déjà le silence.
    if (alert === 0 || !b.fetchedAt) continue;
    const last = parisClock(b.fetchedAt).day;
    if (daysBetween(last, s.today) > WATCH.silentDays) add("muette", `${b.bank}:${last}`, "action", { bank: b.bank, since: last });
  }

  const balances = new Map<string, LedgerEvent>();
  for (const e of activeOperations(s.events)) if (e.type === "balance") balances.set(e.payload.accountId, e);
  const card = cardOf(s, portfolio);
  if (s.flows) watchFlows(s, s.flows, balances, portfolio, card !== null, add);
  watchRhythm(s, portfolio, card, add);
  const proposed = new Set(out.filter((x) => x.kind === "virement").map((x) => x.data.id));
  for (const a of s.accounts) {
    const last = balances.get(a.id);
    if (!isReserve(a.envelope) || !last || last.deviceId === BANK_DEVICE || proposed.has(a.id) || daysBetween(last.date, s.today) <= WATCH.manualDays) continue;
    add("pointage", `${a.id}:${month}`, "action", { id: a.id, account: a.name, since: last.date });
  }

  if (s.progress && !s.progress.simulationOn && s.progressOn) {
    const next = LESSONS.findIndex((_, i) => !lessonPassed(s.progress, i + 1));
    const reminder = Math.floor(daysBetween(s.progressOn, s.today) / WATCH.lessonDays);
    if (next >= 0 && reminder >= 1 && reminder <= WATCH.lessonReminders) add("lecon", `${s.progressOn}:${reminder}`, "info", { number: next + 1, title: LESSONS[next]! });
  }

  watchActive(s, known, add);
  watchPrices(s, portfolio, add);

  if (s.review) {
    const { writtenOn, ...review } = s.review;
    add("bilan", review.month, "info", { ...review }, { day: writtenOn });
  }
  return out;
}

/** Les dates et les seuils qui comptent, même sans lecture des mouvements. */
function watchDates(s: Watched, portfolio: Portfolio, add: Add) {
  for (const a of s.accounts) {
    const ceiling = a.envelope === "Livret A" ? s.rules.livretA.ceiling : a.envelope === "LEP" ? s.rules.lep.ceiling : a.envelope === "LDDS" ? s.rules.ldds.ceiling : null;
    const held = portfolio.accounts.get(a.id)?.cash.toNumber() ?? 0;
    if (ceiling && held >= WATCH.ceiling * ceiling)
      add("plafond", `${a.id}:${ceiling}:${held >= ceiling ? 100 : 90}`, "info", { account: a.name, ceiling, room: Math.max(0, Math.floor(ceiling - held)) }, { verified: true });

    if (a.envelope === "PEA" || a.envelope === "PEA-PME") {
      const five = fiveYears(a, s.choices);
      if (five && Math.abs(daysBetween(s.today, five)) <= WATCH.peaDays) add("pea", `${a.id}:${five}`, "info", { account: a.name, on: five });
    }
  }

  for (const id of Object.keys(PATH) as StepId[]) {
    const back = s.choices?.aside[id];
    const left = back ? daysBetween(back, s.today) : -1;
    if (left >= 0 && left <= WATCH.returnDays && s.plan?.steps.some((x) => x.id === id && x.state !== "fait")) add("reprise", `${id}:${back}`, "action", { step: id }, { day: back! });
  }

  // Le plafond de revenu est révisé en début d'année. Une étape de côté n'est pas rappelée.
  if (s.profile && !(s.plan && isAside(s.plan, "lep")) && s.today.slice(5, 7) === "01") add("lep", s.today.slice(0, 4), "action");

  for (const n of s.news) {
    const left = n.day ? daysBetween(s.today, n.day) : -1;
    if (left >= 0 && left <= WATCH.newsDays) add("date", `${n.day}:${n.source}`, "info", { title: n.title, summary: n.summary, on: n.day!, source: n.source, readOn: n.readOn });
  }

  const better = s.plan && betterCash(savingsLadder(s.plan, reservesOf(s.accounts, portfolio), s.rules), s.comparison, s.facts);
  if (better) {
    const { offer, envelope, rate } = better;
    const net = Math.round(100 * better.net) / 100;
    add("offre", `${offer.id}:${net}:${envelope}:${rate}`, "info", { name: PLATFORM_NAMES[offer.id], envelope, rate, net, yearly: Math.round(better.yearly), source: offer.source, readOn: offer.readOn });
  }

  const split = s.plan && splitOf(s.plan, reservesOf(s.accounts, portfolio));
  if (split && Math.abs(split.actual - split.target) > WATCH.split) {
    const quarter = `${s.today.slice(0, 4)}-T${Math.ceil(Number(s.today.slice(5, 7)) / 3)}`;
    add("ecart", `${split.actual > split.target ? "haut" : "bas"}:${quarter}`, "info", { ...split }, { verified: true });
  }
}

/** Le PEA que MTM ne peut pas lire : ce qu'il reste à noter ou à vérifier. */
function watchPea(s: Watched, portfolio: Portfolio, add: Add) {
  const seen = { verified: true };
  const transfer = waitingTransfer(s.flows, s.accounts, s.events, s.today);
  const held = portfolio.positions.filter((p) => s.accounts.some((a) => a.id === p.accountId && a.pocket === "long"));
  if (transfer) add("achat", `${transfer.account}:${transfer.day}`, "action", { amount: Math.round(transfer.amount), first: held.length === 0 ? 1 : 0 }, { ...seen, day: transfer.day });
  const unknown = unknownTransfer(s.flows, s.choices, s.accounts);
  if (unknown) add("destination", unknown.key, "action", { name: unknown.name }, { ...seen, day: unknown.day });
  const check = statementDue(s.accounts, s.events, s.choices, s.today);
  if (check) add("releve", `${check.account.id}:${check.quarter}`, "action", { account: check.account.name });
  const stale = valueDue(held, s.values, s.market.unpriced ?? [], s.events, s.today);
  if (stale) add("valeur", `${stale.accountId}:${s.today.slice(0, 4)}-T${Math.ceil(Number(s.today.slice(5, 7)) / 3)}`, "action", { name: stale.asset.name });
}

const cardOf = (s: Watched, portfolio: Portfolio) => (s.plan && s.choices ? monthCard({ ...s, plan: s.plan, choices: s.choices, reserves: reservesOf(s.accounts, portfolio) }) : null);
/** Tenir le cap : le versement du mois, le bilan de l'année, et une baisse nette du fonds. */
function watchRhythm(s: Watched, portfolio: Portfolio, card: ReturnType<typeof cardOf>, add: Add) {
  if (card && monthDue(card, s.today)) add("mois", card.month, "action", { month: card.month, amount: card.fund!.amount, automatic: card.automatic ? 1 : 0 }, { day: card.day });
  const review = s.plan && yearReview({ ...s, plan: s.plan, reserves: reservesOf(s.accounts, portfolio) });
  if (review && daysBetween(review.on, s.today) <= RHYTHM.review) add("annee", review.on, "action", { years: review.years }, { day: review.on });
  const long = new Set(s.accounts.filter((a) => a.pocket === "long").map((a) => a.id));
  for (const id of new Set(portfolio.positions.filter((p) => long.has(p.accountId) && p.price && !isManual(s.values, p)).map((p) => p.asset.id))) {
    const { asset, price } = portfolio.positions.find((p) => p.asset.id === id)!;
    const high = s.market.highs?.[id];
    const fall = fallOf(high, price!.close);
    if (fall !== null) add("baisse", `${id}:${high![0]}`, "info", { name: asset.name, percent: Math.floor(100 * fall), since: high![0], ...(s.choices?.fall ? { promise: s.choices.fall } : {}) }, { day: price!.day });
  }
}

/** La simulation : ce que la dernière séance a changé, et les paliers du parcours. Tout y est fictif, sauf les cours. */
function watchActive(s: Watched, known: ReadonlySet<string>, add: Add) {
  const { progress, journey } = s;
  if (!progress || !journey) return;
  const recent = (d: string) => daysBetween(d, s.today) <= WATCH.tradeDays;
  for (const t of s.trades) {
    const { order, fill } = t;
    const name = securityName(order.asset);
    if (fill?.bought && recent(fill.bought.day)) add("ordre", order.id, "info", { name, quantity: order.quantity, price: fill.bought.price, exit: order.exits.at(-1)!.price }, { day: fill.bought.day });
    if (fill?.sold && recent(fill.sold.day)) {
      const { day: on, price, by } = fill.sold;
      add("cloture", order.id, "info", { name, by, price, result: tradeResult(t)!, below: by === "sortie" && price < exitOn(order, on) ? 1 : 0 }, { day: on });
    }
    if ((fill?.state === "expiré" || fill?.state === "refusé") && daysBetween(parisClock(order.placedAt).day, s.today) <= ACTIVE.orderDays + WATCH.tradeDays) add("caduc", order.id, "info", { name, state: fill.state });
  }

  const { status, paper } = journey;
  if (!progress.simulationOn) {
    if (status.gates.length > 0 && status.gates.every((g) => g.done)) add("niveau", "simulation", "info", { step: "simulation" });
    return;
  }
  if (canGoReal(status)) add("niveau", "pret", "info", { step: "pret" });
  // Une fois toutes les conditions annoncées, chacune n'est plus une nouvelle.
  else if (status.level === 2 && !known.has("niveau:pret")) {
    if ((paper?.closed ?? 0) >= ACTIVE.closed) add("niveau", "ordres", "info", { step: "ordres" });
    if (daysBetween(progress.simulationOn, s.today) >= 7 * ACTIVE.weeks) add("niveau", "semaines", "info", { step: "semaines" });
  } else if (status.level > 3) add("niveau", String(status.level), "info", { step: String(status.level) });
}

/** Les cours n'arrivent plus : la simulation est figée, et les placements gardent une vieille valeur. */
function watchPrices(s: Watched, portfolio: Portfolio, add: Add) {
  const tracked = new Set(s.accounts.map((a) => a.id));
  const positions = portfolio.positions.filter((p) => tracked.has(p.accountId));
  // Un titre jamais trouvé reste à son prix d'achat : l'écran Comptes le dit, ce n'est pas une panne.
  const priced = positions.flatMap((p) => (p.price && !isManual(s.values, p) ? [p.price.day] : []));
  const started = s.journey && s.progress?.simulationOn;
  const followed = started ? trackedAssets(s.trades, REFERENCE).map((a) => s.market.closes[a]?.at(-1)?.[0] ?? "") : [];
  if (!started && positions.length === 0) return;
  const refused = s.market.error === KEY_REFUSED;
  // Le titre le plus en retard décide : c'est lui qui attend.
  const last = [...followed, ...priced].sort()[0] ?? "";
  const late = last ? daysBetween(last, s.today) > WATCH.priceDays : started ? s.market.error !== null || daysBetween(started, s.today) > WATCH.priceDays : false;
  if (refused || late)
    add("cours", `${last || "aucun"}:${refused ? "clé" : "lecture"}`, refused ? "action" : "info", {
      refused: refused ? 1 : 0,
      why: s.market.error ?? "EODHD n’a renvoyé aucun cours",
      ...(last ? { since: last } : {}),
      ...(positions.length > 0 ? { held: 1 } : {}),
      ...(started ? {} : { real: 1 }),
    });
}

type Add = (kind: SignalKind, id: string, urgency: Urgency, data?: Signal["data"], more?: Partial<Signal>) => void;
/** Ce que les mouvements ajoutent. Tout est constaté sur les comptes. */
function watchFlows(s: Watched, flows: FlowView, balances: Map<string, LedgerEvent>, portfolio: Portfolio, planned: boolean, add: Add) {
  const seen = { verified: true };
  const gesture = monthlyGesture(s.plan);
  const start = cycleStart(flows, s.today);
  const saved = savedSince(flows, start);
  const done = gesture !== null && saved.amount >= WATCH.gestureShare * gesture.amount;
  const targets = new Set(s.accounts.filter((a) => a.pocket === "long").map((a) => a.id));
  const paidOn = flows.moves.find((m) => m.target && targets.has(m.target) && m.amount < 0)?.day;
  const month = flows.months.at(-1);
  const invested = gesture?.to === "placements" ? (month?.invested ?? 0) : 0;
  if (month && invested > 0) {
    add("versement", month.month, "info", { amount: Math.round(invested), streak: investedStreak(flows) }, { ...seen, day: paidOn ?? s.today });
  } else if (done && saved.last) add("geste", start.slice(0, 7), "info", { amount: Math.round(saved.amount) }, { ...seen, day: saved.last });

  // Un versement régulier s'est arrêté. Sans lecture récente, son absence ne veut rien dire.
  if (gesture?.to === "placements" && daysBetween(flows.readOn, s.today) <= WATCH.silentDays) {
    if (paidOn && daysBetween(paidOn, s.today) >= WATCH.investDays) add("oubli", paidOn, "action", { since: paidOn }, seen);
  }

  const { pay } = flows;
  // Quand la personne a fixé son jour, c'est lui qui compte, pas la paie.
  if (!planned && pay && gesture && !done && daysBetween(pay.last, s.today) <= WATCH.payDays)
    add("paie", pay.last.slice(0, 7), "action", { amount: Math.round(gesture.amount - Math.max(0, saved.amount)), to: gesture.to }, seen);
  // Sans lecture récente, une paie absente ne veut rien dire.
  const late = pay ? daysBetween(pay.next, s.today) : 0;
  if (pay && late >= WATCH.lateDays && late <= 20 && daysBetween(flows.readOn, s.today) <= WATCH.silentDays) add("retard", pay.next, "info", { expected: pay.next }, seen);

  const lastTwo = flows.months.filter((m) => flows.complete.includes(m.month)).slice(-2);
  const { profile } = s;
  if (profile && profile.expenses > 0 && flows.observed && lastTwo.length === 2 && lastTwo.every((m) => m.out > WATCH.overspending * profile.expenses))
    add("profil", lastTwo[1]!.month, "action", { expenses: Math.round(flows.observed.expenses / 10) * 10, declared: profile.expenses }, seen);

  for (const r of flows.regulars)
    // Trois échéances suffisent à le reconnaître. Plus ancien que l'historique, il n'est pas nouveau.
    if (r.count === 3 && r.amount >= WATCH.regular && daysBetween(r.last, s.today) <= 10 && daysBetween(flows.since, r.first) >= 40)
      add("regulier", `${r.key}:${r.first}`, "info", { name: r.name, amount: Math.round(r.amount) }, seen);

  const closed = flows.complete.at(-1);
  if (closed && (flows.fees[closed] ?? 0) >= 1) add("frais", closed, "info", { month: closed, amount: Math.round(flows.fees[closed]!) }, seen);

  const account = pay && s.accounts.find((a) => a.id === pay.account);
  if (account && balances.has(account.id) && pay.next > s.today) {
    const expected = flows.regulars.filter((r) => r.account === account.id && r.next >= s.today && r.next < pay.next).reduce((sum, r) => sum + r.amount, 0);
    const missing = expected - portfolio.accounts.get(account.id)!.cash.toNumber();
    if (expected > 0 && missing > 0) add("creux", pay.next, "action", { missing: Math.ceil(missing), until: pay.next }, seen);
  }

  for (const a of s.accounts) {
    const last = balances.get(a.id);
    // Un livret que la banque transmet se met à jour tout seul.
    if (!isSavings(a.envelope) || !last || last.type !== "balance" || last.deviceId === BANK_DEVICE) continue;
    const moved = pendingTransfers(flows, a.id, last.date);
    const balance = new Decimal(last.payload.amount).plus(moved.amount);
    if (moved.last && moved.amount !== 0 && !balance.isNegative()) add("virement", `${a.id}:${moved.last}:${moved.amount}`, "action", { id: a.id, account: a.name, amount: moved.amount, balance: balance.toFixed(2) }, { ...seen, day: moved.last });
  }
}

const number = (v: string | number | undefined) => Number(v).toLocaleString("fr-FR");
const euros = (v: string | number | undefined) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Number(v));
const cents = (v: string | number | undefined) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(Number(v));
const monthName = (v: string | number | undefined) => new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" }).format(new Date(`${v}-01`));
const ofMonth = (v: string | number | undefined) => (/^[ao]/.test(monthName(v)) ? `d’${monthName(v)}` : `de ${monthName(v)}`);
const date = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
const day = (v: string | number | undefined) => date.format(new Date(String(v))).replace(/^1 /, "1er ");

const fullDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dayYear = (v: string | number | undefined) => fullDate.format(new Date(String(v))).replace(/^1 /, "1er ");

const STEP_DONE: Record<StepId, { title: string; text: string }> = {
  dettes: { title: "Tes crédits chers sont remboursés", text: "Tout ce que tu mets de côté travaille maintenant pour toi." },
  lep: { title: "Ton LEP est ouvert", text: "C’est le livret garanti qui rapporte le plus. Ta réserve peut y aller en premier." },
  reserve: { title: "Ta réserve est complète", text: "Tu peux encaisser un coup dur sans toucher à tes placements. La suite du plan s’ouvre." },
  pea: { title: "Ton PEA est ouvert", text: "Le compteur des cinq ans a démarré, même avec une petite somme dessus." },
  investir: { title: "Ton premier placement à long terme est fait", text: "Le plus dur est passé. La régularité fait le reste." },
};

const SIMULATION = { link: "/court-terme", label: "Voir la simulation" };
const LEVEL_REACHED: Record<string, { title: string; text: string }> = {
  simulation: { title: "Tes 8 leçons sont réussies", text: "La simulation est ouverte : de l’argent fictif, sur les vrais cours de la Bourse de Paris." },
  ordres: { title: `${ACTIVE.closed} ordres fictifs clôturés`, text: "Une condition de plus est remplie. Regarde surtout si tu as suivi tes règles, pas si tu as gagné." },
  semaines: { title: `${ACTIVE.weeks} semaines de simulation`, text: "Une condition de plus est remplie. La régularité compte plus que le résultat." },
  pret: { title: "Toutes les conditions de la simulation sont remplies", text: "Tu peux passer aux petites mises, si tu le veux. Rien ne t’y oblige : la plupart des particuliers y perdent de l’argent." },
  4: { title: "Tu passes aux mises limitées", text: `Ton plafond monte à ${number(100 * ACTIVE.realShare[1])} % de ce que tu as placé à long terme. C’est une limite, pas un objectif.` },
  5: { title: "Tu atteins le dernier niveau", text: `Ton plafond monte à ${number(100 * ACTIVE.realShare[2])} % de ce que tu as placé à long terme. Il ne montera plus.` },
};

export interface SignalText {
  title: string;
  text: string;
  /** Où agir, avec le mot du bouton. */
  link: string;
  label: string;
}
/** Le même texte partout. Sans `amounts`, aucun montant : c'est la version de l'écran verrouillé. */
export function renderSignal({ kind, data: d }: Pick<Signal, "kind" | "data">, { amounts }: { amounts: boolean }): SignalText {
  switch (kind) {
    case "etape":
      return { ...STEP_DONE[d.step as StepId], link: "/long-terme", label: "Voir mon plan" };
    case "reserve":
      return {
        title: d.share === 75 ? "Ta réserve est remplie aux trois quarts" : d.share === 50 ? "Ta réserve est remplie à moitié" : "Ta réserve est remplie au quart",
        text: amounts ? `Il manque ${euros(d.missing)} pour la compléter.` : "Ton argent mis de côté avance vers l’objectif de ton plan.",
        link: "/long-terme",
        label: "Voir mon plan",
      };
    case "taux": {
      const { name, unit } = FACTS[d.fact as FactId];
      return { title: `${name} : ${number(d.value)} ${unit}, au lieu de ${number(d.previous)} ${unit}`, text: "MTM utilise déjà cette valeur dans tes calculs.", link: "/carnet", label: "Voir le carnet" };
    }
    case "dort":
      return {
        title: amounts ? `${euros(d.amount)} dorment sur tes comptes courants` : "De l’argent dort sur tes comptes courants",
        text: amounts
          ? `C’est au-delà d’un mois de dépenses. Sur un livret, cette somme rapporterait au moins ${euros(d.interest)} par an, sans risque.`
          : "Tu as plus d’un mois de dépenses d’avance. Le surplus rapporterait sur un livret, sans risque.",
        link: "/long-terme",
        label: "Voir mon plan",
      };
    case "conseils":
      if (d.review) return { title: "Tes conseils et ton bilan de la semaine sont prêts", text: "Une action par chemin, et ce que tes derniers ordres fictifs t’apprennent.", link: "/court-terme", label: "Lire mon bilan" };
      return { title: "Tes conseils de la semaine sont prêts", text: "Une action par chemin, et ce qui a changé autour de ton argent.", link: "/", label: "Lire mes conseils" };
    case "accord":
      return Number(d.left) === 0
        ? { title: `Ton accord avec ${d.bank} a pris fin`, text: "MTM ne peut plus lire ces comptes. Redonne ton accord pour reprendre le suivi.", link: "/comptes", label: "Renouveler l’accord" }
        : { title: `Ton accord avec ${d.bank} se termine le ${day(d.until)}`, text: "Renouvelle-le avant cette date pour que MTM continue à lire ces comptes.", link: "/comptes", label: "Renouveler l’accord" };
    case "muette":
      return { title: `${d.bank} ne répond plus à MTM`, text: `Le dernier solde lu date du ${day(d.since)}. MTM continue d’essayer. Si cela dure, renouvelle l’accord.`, link: "/comptes", label: "Voir mes banques" };
    case "pointage":
      return { title: `Mets à jour le solde de ${d.account}`, text: `Ce compte ne se met pas à jour tout seul. Son dernier solde date du ${day(d.since)}.`, link: "/comptes", label: "Mettre à jour" };
    case "lecon":
      return { title: `La leçon ${d.number} t’attend`, text: `${d.title}. Quelques minutes, puis un petit quiz.`, link: `/court-terme/lecon/${d.number}`, label: "Lire la leçon" };
    case "paie":
      return {
        title: amounts ? `Ta paie est arrivée : mets ${euros(d.amount)} de côté` : "Ta paie est arrivée : c’est le moment de mettre de côté",
        text: d.to === "réserve" ? "C’est ce que ton plan prévoit ce mois-ci pour ta réserve. Fait maintenant, tu n’y penses plus." : "C’est ce que ton plan prévoit ce mois-ci pour tes placements et tes livrets.",
        link: "/long-terme",
        label: "Voir mon plan",
      };
    case "geste":
      return {
        title: amounts ? `${euros(d.amount)} mis de côté : le geste du mois est fait` : "Le geste du mois est fait",
        text: "MTM a vu le virement sur tes comptes.",
        link: "/comptes",
        label: "Voir mes comptes",
      };
    case "retard":
      return { title: "Ta paie n’est pas encore arrivée", text: `MTM l’attendait vers le ${day(d.expected)}. Garde un œil sur ton solde.`, link: "/comptes", label: "Voir mes comptes" };
    case "profil":
      return {
        title: "Tu dépenses plus que prévu dans ton plan",
        text: amounts
          ? `Environ ${euros(d.expenses)} par mois ces derniers temps, contre ${euros(d.declared)} déclarés. Si c’est durable, mets ta situation à jour : ton plan se recalcule.`
          : "Deux mois de suite. Si c’est durable, mets ta situation à jour : ton plan se recalcule.",
        link: "/comptes",
        label: "Mettre à jour ma situation",
      };
    case "regulier":
      return amounts
        ? { title: `Nouveau paiement régulier : ${d.name}`, text: `Environ ${euros(d.amount)} par mois, depuis trois mois. Vérifie que tu le veux toujours.`, link: "/comptes", label: "Voir mes paiements" }
        : { title: "Un nouveau paiement régulier", text: "Il revient depuis trois mois. Vérifie que tu le veux toujours.", link: "/comptes", label: "Voir mes paiements" };
    case "frais":
      return {
        title: amounts ? `${euros(d.amount)} de frais bancaires en ${monthName(d.month)}` : "Tu as payé des frais bancaires",
        text: "Demande à ta banque à quoi ils correspondent, et s’ils peuvent être évités.",
        link: "/comptes",
        label: "Voir mes comptes",
      };
    case "creux":
      return {
        title: amounts ? `Il pourrait manquer ${euros(d.missing)} avant ta paie` : "Ton compte courant pourrait être trop bas avant ta paie",
        text: `Des paiements réguliers sont attendus d’ici le ${day(d.until)}. Garde de quoi les payer sur ton compte courant.`,
        link: "/comptes",
        label: "Voir mes paiements",
      };
    case "virement": {
      const out = Number(d.amount) < 0;
      return amounts
        ? {
            title: out ? `Tu as repris ${cents(-Number(d.amount))} sur ${d.account}` : `Tu as viré ${cents(d.amount)} vers ${d.account}`,
            text: `La banque ne transmet pas ce compte à MTM. Son nouveau solde est-il de ${cents(d.balance)} ?`,
            link: "/comptes",
            label: `Oui, noter ${cents(d.balance)}`,
          }
        : { title: `Un virement a été vu ${out ? "depuis" : "vers"} ${d.account}`, text: "Confirme son nouveau solde dans MTM.", link: "/comptes", label: "Confirmer le solde" };
    }
    case "versement":
      return {
        title: Number(d.streak) > 1 ? `${d.streak} mois d’affilée que tu verses vers tes placements` : "Ton versement vers tes placements est fait",
        text: amounts ? `MTM a vu ${euros(d.amount)} partir vers eux ce mois-ci. La régularité compte plus que le bon moment.` : "La régularité compte plus que le bon moment.",
        link: "/long-terme",
        label: "Voir mon plan",
      };
    case "oubli":
      return {
        title: "Aucun versement vers tes placements depuis un mois",
        text: `Le dernier date du ${day(d.since)}. Si c’est un choix, touche « J’ai vu ». Sinon, un virement automatique t’évite d’y penser.`,
        link: "/long-terme",
        label: "Voir mon plan",
      };
    case "ecart": {
      const over = Number(d.actual) > Number(d.target);
      return {
        title: over ? "Tes placements pèsent plus que prévu" : "Tes placements pèsent moins que prévu",
        text: `${d.actual} % de ton épargne au-delà de la réserve, pour ${d.target} % visés. ${splitAdvice({ actual: Number(d.actual), target: Number(d.target) })}`,
        link: "/long-terme",
        label: "Voir ma répartition",
      };
    }
    case "pea":
      return {
        title: `${d.account} : cinq ans le ${dayYear(d.on)}`,
        text: "Avant cette date, un retrait ferme en général le PEA. Après, tu peux retirer sans le fermer, et les gains échappent à l’impôt sur le revenu. Les prélèvements sociaux restent dus.",
        link: "/long-terme",
        label: "Voir mon plan",
      };
    case "plafond":
      return Number(d.room) === 0
        ? { title: `${d.account} est plein`, text: `${amounts ? `Son plafond est de ${euros(d.ceiling)}. ` : ""}Il continue à rapporter, mais tu ne peux plus rien y verser.`, link: "/comptes", label: "Voir mes comptes" }
        : {
            title: `${d.account} est presque plein`,
            text: amounts ? `Tu peux encore y verser ${euros(d.room)} avant son plafond de ${euros(d.ceiling)}. Prévois où ira la suite.` : "Il approche de son plafond. Prévois où ira la suite.",
            link: "/comptes",
            label: "Voir mes comptes",
          };
    case "offre":
      return {
        title: `${d.name} rapporte plus que ton ${d.envelope}, impôt déduit`,
        text: `${number(d.net)} % par an contre ${number(d.rate)} %${amounts ? `, soit environ ${euros(d.yearly)} de plus par an sur ce que tu y as` : ""}. L’offre est garantie jusqu’à 100 000 €, mais son taux peut baisser à tout moment.`,
        link: "/long-terme/geste/ranger",
        label: "Comparer",
      };
    case "reprise":
      return { title: `Une étape revient : ${STEP_NAMES[d.step as StepId]}`, text: "Tu l’avais mise de côté jusqu’à maintenant, et elle reprend sa place dans ton parcours. Toujours pas possible ? Tu peux la remettre de côté.", link: "/long-terme", label: "Voir l’étape" };
    case "lep":
      return {
        title: "Nouvelle année : vérifie ton droit au LEP",
        text: "Le plafond de revenu change en général chaque année. Mets à jour ton revenu fiscal avec ton dernier avis d’impôt, MTM refait le calcul.",
        link: "/long-terme",
        label: "Mettre à jour ma situation",
      };
    case "date":
      return { title: `Le ${day(d.on)} : ${d.title}`, text: String(d.summary), link: "/carnet", label: "Voir le carnet" };
    case "ordre":
      return {
        title: `Ton ordre fictif sur ${d.name} est passé`,
        text: amounts ? `${number(d.quantity)} ${Number(d.quantity) > 1 ? "titres achetés" : "titre acheté"} à ${cents(d.price)}. MTM vendra si le cours descend à ${cents(d.exit)}.` : "Le titre est dans ton portefeuille fictif, avec son cours de sortie.",
        ...SIMULATION,
      };
    case "cloture": {
      const won = Number(d.result) >= 0;
      const result = amounts ? ` Vendu ${cents(d.price)}, soit ${won ? "un gain fictif" : "une perte fictive"} de ${cents(Math.abs(Number(d.result)))}, frais compris.` : "";
      return d.by === "sortie"
        ? {
            title: `${d.name} a touché ton cours de sortie`,
            text: `MTM a vendu, comme tu l’avais décidé à froid.${result}${d.below ? " Le titre a ouvert plus bas que ce cours : un seuil ne garantit pas le prix." : ""} Relis ta raison d’achat dans le journal.`,
            ...SIMULATION,
          }
        : { title: `Ta vente fictive de ${d.name} est passée`, text: `${result.trim()} Compare ce résultat à ta raison d’achat, dans le journal.`.trim(), ...SIMULATION };
    }
    case "caduc":
      return d.state === "expiré"
        ? { title: `Ton ordre fictif sur ${d.name} a expiré`, text: `Le cours n’est pas descendu à ta limite en ${ACTIVE.orderDays} jours. Tu n’as rien perdu : ce prix ne te convenait pas.`, ...SIMULATION }
        : { title: `Ton ordre fictif sur ${d.name} n’est pas passé`, text: "Il ne restait pas assez de liquidités fictives au moment de l’exécuter.", ...SIMULATION };
    case "niveau":
      return { ...LEVEL_REACHED[String(d.step)]!, link: "/court-terme", label: "Voir mon parcours" };
    case "cours":
      return {
        title: d.refused ? "MTM ne peut plus lire les cours de Bourse" : "Les cours de Bourse n’arrivent pas",
        text: `${d.refused ? "EODHD refuse la clé. Vérifie le secret EODHD_API_KEY dans Cloudflare." : `${d.why}. MTM continue d’essayer.`} ${d.since ? `Derniers cours lus : ${day(d.since)}. ` : ""}En attendant, ${[...(d.held ? ["tes placements gardent leur dernière valeur connue"] : []), ...(d.real ? [] : ["tes ordres fictifs ne bougent pas"])].join(" et ")}.`,
        ...(d.real ? { link: "/comptes", label: "Voir mes comptes" } : SIMULATION),
      };
    case "achat":
      return {
        title: amounts ? `Versement de ${euros(d.amount)} vu : note ton achat` : "Versement vu : note ton achat",
        text: "L’argent est parti vers ton placement. Une fois l’achat passé, note-le ici : MTM l’a déjà préparé, tu n’as qu’à corriger.",
        link: d.first ? "/long-terme/geste/achat" : "/long-terme/geste/cap",
        label: "Noter mon achat",
      };
    case "destination":
      return {
        title: amounts ? `Ton virement vers ${d.name}, c’est pour ton PEA ?` : "Un virement est-il parti vers ton PEA ?",
        text: "MTM n’en est pas sûr. Dis-le une fois, il reconnaîtra les suivants tout seul.",
        link: "/comptes",
        label: "Répondre",
      };
    case "releve":
      return { title: "Vérifie tes achats avec ton relevé", text: "Un nouveau relevé trimestriel est en général disponible. En une minute, compare-le à ce que tu as noté dans MTM.", link: "/long-terme/geste/cap", label: "Comparer" };
    case "valeur":
      return {
        title: amounts ? `Mets à jour la valeur de ${d.name}` : "Mets à jour la valeur de ton placement",
        text: "Ce placement n’a pas de cours public. Recopie la valeur affichée par ta plateforme, une fois par trimestre suffit.",
        link: "/long-terme/geste/cap",
        label: "Mettre à jour",
      };
    case "mois":
      return d.automatic
        ? { title: `Ton achat ${ofMonth(d.month)} est-il passé ?`, text: "Il devait se faire tout seul. Vérifie sur ta plateforme, puis note-le ici : MTM l’a déjà préparé.", link: "/long-terme/geste/cap", label: "Noter mon achat" }
        : {
            title: amounts ? `Ton versement ${ofMonth(d.month)} : ${euros(d.amount)} vers ton fonds` : `C’est le jour de ton versement ${ofMonth(d.month)}`,
            text: "Le jour que tu as choisi est arrivé. Verse, achète, puis note ton achat : tu n’as pas à deviner le bon moment.",
            link: "/long-terme/geste/cap",
            label: "Voir le versement du mois",
          };
    case "annee":
      return {
        title: Number(d.years) > 1 ? `Déjà ${d.years} ans que tu investis` : "Déjà un an que tu investis",
        text: "Prends cinq minutes pour ton bilan de l’année : ta situation, tes frais, et où diriger tes prochains versements.",
        link: "/long-terme/geste/cap",
        label: "Faire mon bilan",
      };
    case "baisse":
      return {
        title: amounts ? `${d.name} est ${d.percent} % sous son plus haut d’un an` : "Ton fonds a nettement baissé",
        text: `${amounts && d.promise ? `Tu avais écrit : « ${d.promise} » ` : ""}Ton plan a été bâti en comptant une mauvaise année, à −${number(100 * BAD_YEAR)} %. Personne ne sait quand ni si le cours remontera.`,
        link: "/long-terme/geste/cap",
        label: "Relire mon plan",
      };
    case "bilan":
      return { title: `Ton bilan ${ofMonth(d.month)} est prêt`, text: amounts ? String(d.what) : "Ce qui s’est passé, ce que tu as bien fait, et un ajustement.", link: "/carnet", label: "Lire le bilan" };
  }
}

/** Ce que la personne peut couper séparément. */
export const SIGNAL_GROUPS = {
  gestes: { name: "Gestes utiles", hint: "Paie arrivée, argent qui dort, étape qui revient, solde ou relevé à vérifier", kinds: ["paie", "dort", "virement", "pointage", "releve", "valeur", "profil", "lep", "reprise"] },
  versement: { name: "Versement du mois", hint: "Jour choisi, virement vu, achat à noter, versement oublié", kinds: ["mois", "achat", "destination", "versement", "oubli"] },
  banques: { name: "Connexions bancaires", hint: "Accord qui se termine, banque qui ne répond plus", kinds: ["accord", "muette"] },
  mouvements: { name: "Vie de tes comptes", hint: "Paiement régulier nouveau, frais, solde trop bas, paie en retard", kinds: ["creux", "retard", "regulier", "frais"] },
  plan: { name: "Étapes franchies", hint: "Geste du mois fait, réserve qui avance, étape terminée, répartition, bilan de l’année, baisse de ton fonds", kinds: ["etape", "reserve", "geste", "ecart", "annee", "baisse"] },
  taux: { name: "Taux, plafonds et dates", hint: "Taux qui change, livret presque plein, compte garanti mieux payé, date qui approche", kinds: ["taux", "plafond", "offre", "pea", "date"] },
  conseils: { name: "Conseils et bilans", hint: "Quand Claude a rédigé ta semaine ou ton mois", kinds: ["conseils", "bilan"] },
  simulation: { name: "Simulation", hint: "Ordre fictif passé ou expiré, cours de sortie touché, condition remplie, cours non lus", kinds: ["ordre", "cloture", "caduc", "niveau", "cours"] },
  lecons: { name: "Leçons", hint: "Un rappel par semaine, trois au plus", kinds: ["lecon"] },
} as const satisfies Record<string, { name: string; hint: string; kinds: readonly SignalKind[] }>;
export type SignalGroup = keyof typeof SIGNAL_GROUPS;

/** Réglage synchronisé, sous la clé « notifications ». */
export interface NotificationSettings {
  muted: SignalGroup[];
  /** Heures calmes, heure de Paris, HH:MM. */
  from: string;
  to: string;
  /** Montrer les montants sur l'écran verrouillé. */
  amounts: boolean;
}
export const DEFAULT_NOTIFICATIONS: NotificationSettings = { muted: [], from: "21:00", to: "08:00", amounts: false };

const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
/** Un réglage illisible revient à sa valeur par défaut. */
export function notificationSettings(body: unknown): NotificationSettings {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  return {
    muted: Array.isArray(b.muted) ? b.muted.filter((g): g is SignalGroup => typeof g === "string" && Object.hasOwn(SIGNAL_GROUPS, g)) : [],
    from: isTime(b.from) ? b.from : DEFAULT_NOTIFICATIONS.from,
    to: isTime(b.to) ? b.to : DEFAULT_NOTIFICATIONS.to,
    amounts: b.amounts === true,
  };
}
export const isQuiet = ({ from, to }: NotificationSettings, time: string) => (from <= to ? time >= from && time < to : time >= from || time < to);

/** Des taux qui n'entrent dans aucun calcul du plan : ils restent dans le carnet, sans déranger. */
const BACKGROUND_FACTS: readonly string[] = ["inflation", "bceDepot"] satisfies FactId[];
const RANK: Record<Urgency, number> = { urgent: 0, action: 1, info: 2 };
/**
 * La notification à envoyer maintenant, s'il en faut une : la plus importante, et le nombre de celles qu'elle résume.
 * Une par jour au plus. Seule une urgence passe outre, jamais pendant les heures calmes.
 */
export function choosePush(waiting: StoredSignal[], settings: NotificationSettings, now: Date, lastDay: string | null): { signal: StoredSignal; others: number } | null {
  const { day: today, time } = parisClock(now);
  if (isQuiet(settings, time)) return null;
  const muted = new Set<SignalKind>(settings.muted.flatMap((g) => SIGNAL_GROUPS[g].kinds));
  const kept = waiting
    .filter((s) => !s.readAt && !muted.has(s.kind) && !BACKGROUND_FACTS.includes(String(s.data.fact)) && now.getTime() - Date.parse(s.createdAt) < 3 * 86_400_000)
    .sort((a, b) => RANK[a.urgency] - RANK[b.urgency] || b.createdAt.localeCompare(a.createdAt));
  const [signal] = kept;
  if (!signal || (lastDay === today && signal.urgency !== "urgent")) return null;
  return { signal, others: kept.length - 1 };
}

/** Le geste qui prend la place de « Cette semaine » : le plus pressant, pas encore vu, de moins de trois jours. */
export const pressing = (signals: StoredSignal[], today: string) =>
  signals
    .filter((s) => s.urgency !== "info" && !s.readAt && (s.urgency === "urgent" || daysBetween(s.day, today) < 3))
    .sort((a, b) => RANK[a.urgency] - RANK[b.urgency] || b.createdAt.localeCompare(a.createdAt))[0] ?? null;
