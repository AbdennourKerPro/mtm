import { useEffect } from "react";
import { Accounts } from "./Accounts.tsx";
import { Assistant } from "./Assistant.tsx";
import { useAssistant } from "./useAssistant.ts";
import { useBanks } from "./useBanks.ts";
import { History } from "./History.tsx";
import { Home } from "./Home.tsx";
import { Logo } from "./Logo.tsx";
import { Plan } from "./Plan.tsx";
import { follow, usePath } from "./router.ts";
import { type Snapshot, synchronize, useStore } from "./store.ts";

const tabs = [
  { path: "/", name: "Accueil", icon: "M4.5 11.6a2 2 0 0 1 .7-1.5l5.5-4.8a2 2 0 0 1 2.6 0l5.5 4.8a2 2 0 0 1 .7 1.5V17a2.5 2.5 0 0 1-2.5 2.5h-2v-3a2.5 2.5 0 0 0-5 0v3H7A2.5 2.5 0 0 1 4.5 17z" },
  { path: "/comptes", name: "Comptes", icon: "M16.5 5H7a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4.5a3 3 0 0 0-3-3H7.5M15.5 13.75h.5" },
  { path: "/plan", name: "Plan", icon: "M6 20V5.2c3.7-1.8 7 1.8 11.2.3.5-.2.8 0 .8.5v6.2c0 .5-.2.8-.7 1C13 14.6 9.7 11.2 6 13" },
  { path: "/assistant", name: "Assistant", icon: "M7 5h10a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3h-5l-3.6 3.2c-.5.4-1.4.1-1.4-.6V16a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM9 10.5h6" },
] as const;
/** Ouvert depuis Comptes : il n'a pas d'onglet, celui des comptes reste allumé. */
const past = { path: "/historique", name: "Historique" } as const;

export function App() {
  const path = usePath();
  const store = useStore();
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
        <Logo />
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
        {screen === past && (
          <a className="back" href="/comptes" onClick={follow}>
            Retour aux comptes
          </a>
        )}
        <h1 className={screen.path === "/" ? "visually-hidden" : undefined}>{screen.name}</h1>
        {!store.ready ? null : screen.path === "/historique" ? (
          <History store={store} />
        ) : screen.path === "/comptes" ? (
          <Accounts store={store} banks={banks} />
        ) : screen.path === "/plan" ? (
          <Plan store={store} />
        ) : screen.path === "/assistant" ? (
          <Assistant store={store} chat={chat} />
        ) : (
          <Home store={store} />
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
