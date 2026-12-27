import {
  type Account,
  buildPlan,
  computePortfolio,
  describeSituation,
  type LedgerEvent,
  type Plan,
  type Profile,
  reservesOf,
  type Rules,
  type SettingsDocument,
} from "@mtm/core";
import { parisDay } from "./contents.ts";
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
    const plan = profile && buildPlan(profile, reservesOf(accounts, computePortfolio(events)), rules);
    return { today: parisDay(now), events, documents, accounts, profile, rules, plan };
  }
}

export const situationOf = (s: State) => describeSituation(s.accounts, s.events, s.profile, s.today, s.rules);
