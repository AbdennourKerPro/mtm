import {
  type Account,
  type Choices,
  buildPlan,
  computePortfolio,
  describeSituation,
  type FlowView,
  type Journey,
  journeyOf,
  type LedgerEvent,
  manualValues,
  type Path,
  type PathContext,
  asideSteps,
  pathChoices,
  pathOf,
  type Plan,
  type Profile,
  type Progress,
  reservesOf,
  type Rules,
  type SettingsDocument,
  type Trade,
  tradesOf,
  type Values,
  withValues,
} from "@mtm/core";
import { parisDay } from "./contents.ts";
import { readFlows } from "./moves.ts";
import { readMarket } from "./prices.ts";
import { sync } from "./sync.ts";

export interface State {
  today: string;
  events: LedgerEvent[];
  documents: SettingsDocument[];
  /** Comptes réels suivis. */
  accounts: Account[];
  profile: Profile | null;
  rules: Rules;
  plan: Plan | null;
  /** Le parcours à long terme, geste par geste. Null sans situation décrite. */
  long: { path: Path; context: PathContext } | null;
  progress: Progress | null;
  trades: Trade[];
  /** Avancement du parcours court terme. */
  journey: Journey;
  flows: FlowView | null;
  /** `held` comprend les valeurs saisies à la main. */
  market: Awaited<ReturnType<typeof readMarket>>;
  choices: Choices;
  values: Values;
}

export async function readState(db: D1Database, now: Date, rules: Rules): Promise<State> {
  const events: LedgerEvent[] = [];
  for (let cursor = 0; ; ) {
    const page = await sync(db, { cursor, events: [], documents: [] }, now);
    events.push(...page.events);
    cursor = page.cursor;
    if (page.more) continue;
    const { documents } = page;
    const accounts = documents.filter((d) => d.key.startsWith("account:")).map((d) => d.body as Account).filter((a) => !a.hidden);
    const profile = (documents.find((d) => d.key === "profile")?.body as Profile | undefined) ?? null;
    const today = parisDay(now);
    const { progress, trades } = tradesOf(documents);
    const [quoted, flows] = await Promise.all([readMarket(db, now), readFlows(db, now)]);
    const values = manualValues(documents.find((d) => d.key === "valeurs")?.body);
    const market = { ...quoted, held: withValues(quoted.held, values) };
    const reserves = reservesOf(accounts, computePortfolio(events, market.held));
    const choices = pathChoices(documents.find((d) => d.key === "parcours")?.body);
    const plan = profile && buildPlan(profile, reserves, rules, asideSteps(choices, today));
    const long = plan && { path: pathOf(plan, choices, reserves, flows), context: { plan, reserves, rules, choices } };
    return { choices, values, long, flows, market, today, events, documents, accounts, profile, rules, plan, progress, trades, journey: journeyOf({ accounts, events, progress, trades, closes: market.closes, plan, today }) };
  }
}

export const situationOf = (s: State) => describeSituation(s.accounts, s.events, s.profile, s.today, s.rules, s.market.held, asideSteps(s.choices, s.today));
