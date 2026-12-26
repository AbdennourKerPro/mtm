import { useEffect } from "react";
import { Accounts } from "./Accounts.tsx";
import { Assistant } from "./Assistant.tsx";
import { useAssistant } from "./useAssistant.ts";
import { useBanks } from "./useBanks.ts";
import { History } from "./History.tsx";
import { Home } from "./Home.tsx";
import { Plan } from "./Plan.tsx";
import { follow, usePath } from "./router.ts";
import { type Snapshot, synchronize, useStore } from "./store.ts";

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
