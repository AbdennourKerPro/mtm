import { ACTIVE, activeStatus, type ActiveStatus, type Broken, type Closes, isOpen, isWaiting, LEVELS, loweredExit, type Paper, paperView, parisClock, type Progress, type RealPocket, type Trade } from "./active.ts";
import { activeOperations, type LedgerEvent } from "./events.ts";
import { REFERENCE, securityName } from "./market.ts";
import type { Plan } from "./plan.ts";
import { type Account, computePortfolio, sumTotals } from "./portfolio.ts";
import { about } from "./situation.ts";

export interface Journey {
  paper: Paper | null;
  status: ActiveStatus;
}

/** Où en est le parcours court terme : même calcul sur l'appareil et sur le serveur. */
export function journeyOf(s: { accounts: Account[]; events: LedgerEvent[]; progress: Progress | null; trades: Trade[]; closes: Closes; plan: Plan | null; today: string }): Journey {
  const portfolio = computePortfolio(s.events);
  const totals = (pocket: Account["pocket"]) => sumTotals(s.accounts.filter((a) => a.pocket === pocket).flatMap((a) => portfolio.accounts.get(a.id) ?? []));
  const court = totals("court");
  const ids = new Set(s.accounts.filter((a) => a.pocket === "court").map((a) => a.id));
  let lastSale: string | null = null;
  for (const e of activeOperations(s.events)) if (e.type === "sell" && ids.has(e.payload.accountId)) lastSale = e.date;
  const real: RealPocket = {
    cost: court.cost.toNumber(),
    contributed: court.contributed.toNumber(),
    realized: court.realized.plus(court.dividends).toNumber(),
    lastSale,
  };
  const paper = s.progress?.simulationOn ? paperView(s.trades, s.closes, s.progress.simulationOn, REFERENCE) : null;
  return { paper, status: activeStatus(s.progress, paper, s.plan, totals("long").cost.toNumber(), real, s.today) };
}

const shortly = (day: string, n: number) => new Date(Date.parse(day) - n * 86_400_000).toISOString().slice(0, 10);
const eur = (v: number) => `${v.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €`;
const BROKEN_TEXT: Record<Broken, string> = { perte: "perte prévue de plus de 1 % du portefeuille", taille: "titre à plus de 20 % du portefeuille" };

function describeTrade({ order, fill }: Trade): string {
  const [first, ...moves] = order.exits;
  const state =
    order.cancelled && !fill
      ? "annulé"
      : !fill
        ? "en attente"
        : !fill.bought
          ? fill.state
          : `acheté ${eur(fill.bought.price)} le ${fill.bought.day}${fill.sold ? `, vendu ${eur(fill.sold.price)} le ${fill.sold.day} (${fill.sold.by === "sortie" ? "cours de sortie touché" : `vente décidée, raison : « ${order.sale?.why ?? ""} »`})` : ", encore détenu"}`;
  return [
    `- ${securityName(order.asset)} : ${order.quantity} titres, ordre ${order.kind === "limite" ? `limité à ${eur(order.limit!)}` : "au marché"} passé le ${parisClock(order.placedAt).day}, ${state}.`,
    `Raison écrite : « ${order.why} ». Cours de sortie : ${eur(first!.price)}${moves.map((e) => `, puis ${eur(e.price)} le ${parisClock(e.at).day}`).join("")}.`,
    `Règles : ${[...order.broken.map((b) => BROKEN_TEXT[b]), ...(loweredExit(order) ? ["cours de sortie abaissé"] : [])].join(", ") || "respectées"}.`,
  ].join(" ");
}

/** Ce que Claude reçoit sur le parcours court terme. Le portefeuille est fictif : ses titres et ses montants peuvent partir tels quels. */
export function describeActive(progress: Progress | null, { status, paper }: Journey, trades: Trade[], today: string): string[] {
  if (!progress || status.level === 0) return ["Court terme : parcours pas encore commencé."];
  const lines = [
    `Court terme : niveau ${status.level} sur ${LEVELS.length}, ${LEVELS[status.level - 1]}.`,
    ...status.gates.map((g) => `- ${g.text} : ${g.done ? "fait" : "pas encore"}${g.detail ? ` (${g.detail})` : ""}`),
  ];
  if (status.setbackUntil) lines.push(`Retour à la simulation jusqu'au ${status.setbackUntil}, après une perte réelle de plus d'un quart des versements.`);
  if (status.level > 2) lines.push(`Plafond de la poche réelle à ce niveau : ${about(status.cap)}.`);
  if (!paper) return lines;
  lines.push(
    `Portefeuille fictif : ${eur(paper.value)} pour ${eur(ACTIVE.paperCash)} au départ, dont ${eur(paper.cash)} de liquidités.${paper.reference === null ? "" : ` La même somme sur un fonds monde vaudrait ${eur(paper.reference)}.`}`,
  );
  const since = shortly(today, 14);
  const recent = trades.filter((t) => isOpen(t) || isWaiting(t) || parisClock(t.order.placedAt).day >= since || (t.fill?.sold?.day ?? "") >= since).slice(-20);
  if (recent.length === 0) lines.push("Journal fictif : aucun ordre ces deux dernières semaines.");
  else lines.push("Journal fictif, ordres en cours et des deux dernières semaines. Les raisons sont écrites par la personne :", ...recent.map(describeTrade));
  return lines;
}
