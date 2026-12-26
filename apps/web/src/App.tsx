import { computePortfolio, type Pocket as PocketId, sumTotals } from "@mtm/core";
import { useEffect, useMemo } from "react";
import { Assistant } from "./Assistant.tsx";
import { useAssistant } from "./useAssistant.ts";
import { useBanks } from "./useBanks.ts";
import { money } from "./format.ts";
import { Indicators } from "./Indicators.tsx";
import { useInstall } from "./install.ts";
import { Journal } from "./Journal.tsx";
import { Plan, stepTitle } from "./Plan.tsx";
import { Pocket } from "./Pocket.tsx";
import { Portfolio } from "./Portfolio.tsx";
import { follow, usePath } from "./router.ts";
import { type SessionState, useSession } from "./session.ts";
import { type Snapshot, synchronize, useStore } from "./store.ts";
import { usePlan } from "./usePlan.ts";

const tabs = [
  { path: "/", name: "Accueil", icon: "M4 11.5 12 4l8 7.5V20h-5.5v-5h-5v5H4z" },
  { path: "/comptes", name: "Comptes", icon: "M4 7.5h14a2 2 0 0 1 2 2V18H6a2 2 0 0 1-2-2zm0 0V6h12v1.5M16 13h4" },
  { path: "/plan", name: "Plan", icon: "M6 20V4M6 5h11l-2.5 3.5L17 12H6" },
  { path: "/assistant", name: "Assistant", icon: "M4 5h16v11H11l-4.5 4v-4H4zM8.5 10.5h7" },
] as const;
/** Ouvert depuis Comptes : il n'a pas d'onglet, celui des comptes reste allumé. */
const past = { path: "/historique", name: "Historique" } as const;

export function App() {
  const path = usePath();
  const store = useStore();
  const state = useSession(store.sync);
  const banks = useBanks(store.sync);
  const chat = useAssistant();
  const screen = path === past.path ? past : (tabs.find((t) => t.path === path) ?? tabs[0]);
  const tab = screen === past ? "/comptes" : screen.path;

  useEffect(() => {
    document.title = screen.path === "/" ? "MTM" : `${screen.name}, MTM`;
  }, [screen]);

  return (
    <div className="shell">
      <nav aria-label="Écrans">
        <span className="brand">MTM</span>
        {tabs.map((t) => (
          <a key={t.path} href={t.path} onClick={follow} aria-current={t.path === tab ? (t.path === path ? "page" : "true") : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={t.icon} />
            </svg>
            <span>{t.name}</span>
          </a>
        ))}
      </nav>
      <main>
        <SyncNotice store={store} />
        <h1 className={screen.path === "/" ? "visually-hidden" : undefined}>{screen.name}</h1>
        {!store.ready ? null : screen.path === "/historique" ? (
          <Journal store={store} />
        ) : screen.path === "/comptes" ? (
          <Portfolio store={store} banks={banks} />
                ) : screen.path === "/plan" ? (
          <Plan store={store} />
        ) : screen.path === "/assistant" ? (
          <Assistant store={store} chat={chat} />
        ) : (
          <>
            <Today state={state} store={store} />
            <Indicators store={store} />
          </>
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
