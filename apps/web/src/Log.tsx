import { type AdviceBundle, daysBetween, pressing, renderSignal, type StoredSignal } from "@mtm/core";
import { type ReactNode, useEffect, useState } from "react";
import { BalanceForm } from "./AccountForm.tsx";
import { Source } from "./Advice.tsx";
import { day } from "./format.ts";
import { useNotifications } from "./notifications.ts";
import { follow } from "./router.ts";
import { markRead, type Snapshot } from "./store.ts";
import { startConnection } from "./useBanks.ts";

interface Entry {
  key: string;
  day: string;
  title: string;
  text: string;
  signal?: StoredSignal;
  source?: { url: string; readOn: string };
}
const today = () => new Date().toLocaleDateString("sv-SE");
const weekday = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const named = (date: string) => weekday.format(new Date(date)).replace(/ 1 /, " 1er ");
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const when = (date: string) => {
  const ago = daysBetween(date, today());
  return ago === 0 ? "Aujourd’hui" : ago === 1 ? "Hier" : capital(named(date));
};
const isTodo = (s: StoredSignal | undefined) => s !== undefined && s.urgency !== "info" && !s.readAt;

/** Les signaux de MTM et les nouveautés de la semaine, du plus récent au plus ancien. */
export function entriesOf(bundle: AdviceBundle | null): Entry[] {
  if (!bundle) return [];
  // Une copie gardée avant cette version n'a pas encore de signaux.
  const signals = (bundle.signals ?? []).map((signal): Entry => {
    const { title, text } = renderSignal(signal, { amounts: true });
    const { source, readOn } = signal.data;
    return { key: signal.key, day: signal.day, title, text, signal, ...(source && readOn ? { source: { url: String(source), readOn: String(readOn) } } : {}) };
  });
  const news = (bundle.advice?.changes ?? []).map(
    ({ news: n, forYou }): Entry => ({ key: n.id, day: n.readOn, title: n.title, text: n.day ? `${forYou} Date à retenir : ${day(n.day)}.` : forYou, source: { url: n.source, readOn: n.readOn } }),
  );
  return [...signals, ...news].sort((a, b) => b.day.localeCompare(a.day));
}

/** Le bouton d'un signal fait le geste, ou ouvre l'écran où le faire. */
function SignalAction({ signal, store, className }: { signal: StoredSignal; store: Snapshot; className?: string }) {
  const [balancing, setBalancing] = useState(false);
  const [error, setError] = useState("");
  const { link, label } = renderSignal(signal, { amounts: true });
  const account = signal.kind === "pointage" ? store.accounts.find((a) => a.id === signal.data.id) : undefined;
  if (signal.kind === "accord")
    return (
      <>
        <button type="button" className={className} onClick={() => startConnection(String(signal.data.bank)).catch((e: Error) => setError(e.message))}>
          {label}
        </button>
        {error && <p role="alert">{error}</p>}
      </>
    );
  if (account)
    return (
      <>
        <button type="button" className={className} onClick={() => setBalancing(true)}>
          {label}
        </button>
        {balancing && (
          <BalanceForm
            account={account}
            onClose={(saved) => {
              setBalancing(false);
              if (saved) void markRead([signal.key]);
            }}
          />
        )}
      </>
    );
  return (
    <a className={["button", className].filter(Boolean).join(" ")} href={link} onClick={follow}>
      {label}
    </a>
  );
}

function Entries({ entries, store }: { entries: Entry[]; store: Snapshot }) {
  // Vu ici : inutile d'en faire une notification. Un geste, lui, reste à faire.
  const seen = entries.flatMap(({ signal: s }) => (s?.urgency === "info" && !s.readAt ? [s.key] : [])).join("\n");
  useEffect(() => {
    if (seen) void markRead(seen.split("\n"));
  }, [seen]);
  return (
    <ol>
      {entries.map((e) => (
        <li key={e.key} className={isTodo(e.signal) ? "todo" : e.signal?.verified ? "verified" : undefined}>
          <p className="date">
            {when(e.day)}
            {isTodo(e.signal) && ", à faire"}
          </p>
          <h3>{e.title}</h3>
          <p>{e.text}</p>
          {e.source && <Source url={e.source.url} readOn={e.source.readOn} />}
          {isTodo(e.signal) && (
            <div className="actions">
              <SignalAction signal={e.signal!} store={store} className="quiet" />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Le geste du jour, à la place de « Cette semaine ». Null s'il n'y en a pas. */
export const todaySignal = (bundle: AdviceBundle | null) => pressing(bundle?.signals ?? [], today());
export function Today({ signal, store }: { signal: StoredSignal; store: Snapshot }) {
  const { title, text } = renderSignal(signal, { amounts: true });
  return (
    <section className="beacon today">
      <p className="day">Aujourd’hui, {named(today())}</p>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="actions">
        <SignalAction signal={signal} store={store} />
        <button type="button" className="quiet" onClick={() => void markRead([signal.key])}>
          J’ai vu
        </button>
      </div>
    </section>
  );
}

/** Assez pour voir ce qui bouge, sans repousser l'argent trop bas sur un téléphone. */
const ON_HOME = 3;
export function LogSection({ store, except }: { store: Snapshot; except: string | null }) {
  const { state } = useNotifications();
  const entries = entriesOf(store.advice).filter((e) => e.key !== except);
  if (entries.length === 0) return null;
  return (
    <section className="log">
      <h2>Carnet de route</h2>
      <Entries entries={entries.slice(0, ON_HOME)} store={store} />
      <div className="byline">
        {entries.length > ON_HOME && (
          <a href="/carnet" onClick={follow}>
            Tout le carnet
          </a>
        )}
        <a href="/reglages" onClick={follow}>
          {state === "éteint" ? "Recevoir ces nouvelles en notification" : "Réglages des notifications"}
        </a>
      </div>
    </section>
  );
}

const Legend = ({ children }: { children: ReactNode }) => <p className="hint">{children}</p>;
export function LogScreen({ store }: { store: Snapshot }) {
  const entries = entriesOf(store.advice);
  if (entries.length === 0)
    return (
      <section className="empty">
        <h2>Ton carnet est vide</h2>
        <p>MTM y note ce qu’il remarque : une étape franchie, un taux qui change, un geste utile. Il regarde toutes les demi-heures.</p>
      </section>
    );
  return (
    <section className="log">
      <Legend>Point plein : MTM l’a constaté sur tes comptes. Point jaune : un geste t’attend. Le carnet garde deux mois.</Legend>
      <Entries entries={entries} store={store} />
      <p>
        <a href="/reglages" onClick={follow}>
          Réglages des notifications
        </a>
      </p>
    </section>
  );
}
