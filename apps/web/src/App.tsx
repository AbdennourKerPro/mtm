import { computePortfolio, type Pocket as PocketId, sumTotals } from "@mtm/core";
import { type ReactNode, useEffect, useMemo } from "react";
import { useBanks } from "./useBanks.ts";
import { money } from "./format.ts";
import { useInstall } from "./install.ts";
import { Journal } from "./Journal.tsx";
import { Plan, stepTitle } from "./Plan.tsx";
import { Pocket } from "./Pocket.tsx";
import { Portfolio } from "./Portfolio.tsx";
import { follow, usePath } from "./router.ts";
import { type SessionState, useSession } from "./session.ts";
import { type Snapshot, synchronize, useStore } from "./store.ts";
import { usePlan } from "./usePlan.ts";

const icons: Record<string, ReactNode> = {
  "/": <path d="M4 18h16M7 18a5 5 0 0 1 10 0M12 6v3M4.5 10.5l2 1.6M19.5 10.5l-2 1.6" />,
  "/portefeuille": <path d="M4 7.5h14a2 2 0 0 1 2 2V18H6a2 2 0 0 1-2-2zm0 0V6h12v1.5M16 13h4" />,
  "/indicateurs": <path d="M4 19V5M4 19h16M7.5 15l3.5-5 3.5 2.5L19 6" />,
  "/plan": <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12zM15.5 3.8a8.5 8.5 0 0 1 4.7 4.7h-4.7z" />,
  "/journal": <path d="M6 4h12v16H6zM9 8.5h6M9 12h6M9 15.5h3.5" />,
  "/assistant": <path d="M4 5h16v11H11l-4.5 4v-4H4zM8.5 10.5h7" />,
};

const screens = [
  { path: "/", name: "Aujourd’hui" },
  { path: "/portefeuille", name: "Portefeuille" },
  {
    path: "/indicateurs",
    name: "Indicateurs",
    empty: "Rien à mesurer pour l’instant",
    next: "Performance, risque et répartition s’afficheront quand tu auras un premier placement et que les cours des titres seront branchés.",
  },
  { path: "/plan", name: "Plan" },
  { path: "/journal", name: "Journal" },
  {
    path: "/assistant",
    name: "Assistant",
    empty: "L’assistant n’est pas encore branché",
    next: "Il expliquera tes chiffres et répondra à tes questions. Il ne passera jamais d’ordre à ta place.",
  },
] as const;

export function App() {
  const path = usePath();
  const store = useStore();
  const state = useSession(store.sync);
  const banks = useBanks(store.sync);
  const screen = screens.find((s) => s.path === path) ?? screens[0];

  useEffect(() => {
    document.title = screen.path === "/" ? "MTM" : `${screen.name}, MTM`;
  }, [screen]);

  return (
    <div className="shell">
      <nav aria-label="Écrans">
        <span className="brand">MTM</span>
        {screens.map((s) => (
          <a
            key={s.path}
            href={s.path}
            onClick={follow}
            aria-current={s === screen ? "page" : undefined}
            className={s.path === "/assistant" ? "nav-assistant" : undefined}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {icons[s.path]}
            </svg>
            <span>{s.name}</span>
          </a>
        ))}
      </nav>
      <main>
        <SyncNotice store={store} />
        <h1>{screen.name}</h1>
        {"empty" in screen ? (
          <section className="empty">
            <h2>{screen.empty}</h2>
            <p>{screen.next}</p>
          </section>
        ) : !store.ready ? null : screen.path === "/journal" ? (
          <Journal store={store} />
        ) : screen.path === "/portefeuille" ? (
          <Portfolio store={store} banks={banks} />
        ) : screen.path === "/plan" ? (
          <Plan store={store} />
        ) : (
          <Today state={state} store={store} />
        )}
      </main>
    </div>
  );
}

function SyncNotice({ store }: { store: Snapshot }) {
  const waiting =
    store.pending === 0 ? "" : store.pending === 1 ? " Une modification attend d’être envoyée." : ` ${store.pending} modifications attendent d’être envoyées.`;
  if (store.sync === "expiré")
    return (
      <div className="notice" role="alert">
        <p>Ta session a expiré. Reconnecte-toi pour synchroniser.{waiting}</p>
        <a className="button" href="/api/reconnect">
          Se reconnecter
        </a>
      </div>
    );
  if (store.sync === "hors connexion")
    return (
      <div className="notice" role="status">
        <p>Hors connexion. Tu peux continuer, tout sera envoyé au retour du réseau.{waiting}</p>
      </div>
    );
  if (store.sync === "erreur")
    return (
      <div className="notice" role="alert">
        <p>La synchronisation a échoué. Tes opérations restent enregistrées sur cet appareil.{waiting}</p>
        <button type="button" onClick={() => void synchronize()}>
          Réessayer
        </button>
      </div>
    );
  return null;
}

function Today({ state, store }: { state: SessionState; store: Snapshot }) {
  const portfolio = useMemo(() => computePortfolio(store.events), [store.events]);
  const view = usePlan(store);
  const next = view?.plan.steps.find((s) => s.state === "maintenant");
  const summary = (pocket: PocketId) => {
    const totals = store.accounts.flatMap((a) => (a.pocket === pocket ? (portfolio.accounts.get(a.id) ?? []) : []));
    if (totals.length === 0) return pocket === "reserve" ? "Ajoute tes livrets et comptes dans le portefeuille" : "Rien de placé pour l’instant";
    const { cost, cash } = sumTotals(totals);
    if (pocket === "reserve") return `${money(cash)} disponibles`;
    return `${money(cost)} investis, ${money(cash)} de liquidités`;
  };
  return (
    <>
      <a className="next" href="/plan" onClick={follow}>
        <span>{next ? "Ta prochaine étape" : view ? "Ton plan" : "Pour commencer"}</span>
        <strong>{next ? stepTitle(view!, next.id) : view ? "Continue tes versements chaque mois" : "Décris ta situation, MTM te propose un plan"}</strong>
      </a>
      <div className="pockets">
        <Pocket horizon="reserve" name="Réserve" purpose="L’argent disponible à tout moment, sans risque." state={summary("reserve")} />
        <Pocket horizon="long" name="Long terme" purpose="Un patrimoine qui se construit par versements réguliers." state={summary("long")} />
        <Pocket horizon="court" name="Court terme" purpose="Des gains rapides mais incertains, avec un risque plafonné." state={summary("court")} />
      </div>
      <Device state={state} store={store} />
    </>
  );
}

const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

function Device({ state, store }: { state: SessionState; store: Snapshot }) {
  const { installed, install } = useInstall();
  const isApple = /iPhone|iPad/.test(navigator.userAgent);
  const session = state.status === "connecté" ? state.session : null;
  const waiting = state.status === "chargement" ? "Vérification" : "Non vérifié";

  return (
    <section className="device">
      <h2>Cet appareil</h2>
      <dl>
        <dt>Compte</dt>
        <dd>{session ? session.email : waiting}</dd>
        <dt>Session ouverte jusqu’au</dt>
        <dd>{session ? day.format(session.expiresAt * 1000) : waiting}</dd>
        <dt>Base de données</dt>
        <dd>{session ? (session.database === "ok" ? "Joignable" : "Indisponible") : waiting}</dd>
        <dt>Dernière synchronisation</dt>
        <dd>{store.syncedAt ? day.format(store.syncedAt) : "Pas encore"}</dd>
        <dt>Application</dt>
        <dd>
          {installed ? (
            "Installée"
          ) : install ? (
            <button type="button" onClick={install}>
              Installer MTM
            </button>
          ) : isApple ? (
            "Dans Safari : Partager, puis Sur l’écran d’accueil"
          ) : (
            "Ouverte dans le navigateur"
          )}
        </dd>
      </dl>
    </section>
  );
}
