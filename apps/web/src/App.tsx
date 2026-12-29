import { LESSONS } from "@mtm/core";
import { useEffect } from "react";
import { Accounts } from "./Accounts.tsx";
import { Active } from "./Active.tsx";
import { Assistant } from "./Assistant.tsx";
import { useAssistant } from "./useAssistant.ts";
import { useBanks } from "./useBanks.ts";
import { History } from "./History.tsx";
import { Home } from "./Home.tsx";
import { LessonScreen } from "./Lesson.tsx";
import { LogScreen } from "./Log.tsx";
import { Logo } from "./Logo.tsx";
import { Plan } from "./Plan.tsx";
import { follow, go, usePath } from "./router.ts";
import { Settings } from "./Settings.tsx";
import { type Snapshot, synchronize, useStore } from "./store.ts";

const tabs = [
  { path: "/", name: "Accueil", icon: "M4.5 11.6a2 2 0 0 1 .7-1.5l5.5-4.8a2 2 0 0 1 2.6 0l5.5 4.8a2 2 0 0 1 .7 1.5V17a2.5 2.5 0 0 1-2.5 2.5h-2v-3a2.5 2.5 0 0 0-5 0v3H7A2.5 2.5 0 0 1 4.5 17z" },
  { path: "/long-terme", name: "Long terme", icon: "M6 20V5.2c3.7-1.8 7 1.8 11.2.3.5-.2.8 0 .8.5v6.2c0 .5-.2.8-.7 1C13 14.6 9.7 11.2 6 13" },
  { path: "/court-terme", name: "Court terme", icon: "M4 16.5l4.2-5.2a1 1 0 0 1 1.5-.1l2.4 2.3a1 1 0 0 0 1.5-.2L17 8M14 7.5h3.5V11" },
  { path: "/comptes", name: "Comptes", icon: "M16.5 5H7a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4.5a3 3 0 0 0-3-3H7.5M15.5 13.75h.5" },
] as const;
/** Sans onglet : ouverts depuis un autre écran, dont l'onglet reste allumé. */
const inner = [
  { path: "/historique", name: "Historique", tab: "/comptes", back: "Retour aux comptes" },
  { path: "/assistant", name: "Assistant", tab: "/", back: "Retour à l’accueil" },
  { path: "/carnet", name: "Carnet de route", tab: "/", back: "Retour à l’accueil" },
  { path: "/reglages", name: "Notifications", tab: "/", back: "Retour à l’accueil" },
] as const;

export function App() {
  const path = usePath();
  const store = useStore();
  const banks = useBanks(store.sync);
  const chat = useAssistant();
  const askAbout = (question: string) => {
    chat.setDraft(question);
    go("/assistant");
  };
  const number = Number(path.match(/^\/court-terme\/lecon\/([1-8])$/)?.[1] ?? 0);
  const within = number > 0 ? { path, name: LESSONS[number - 1]!, tab: "/court-terme", back: "Retour au court terme" } : inner.find((s) => s.path === path);
  const screen = within ?? tabs.find((t) => t.path === path) ?? tabs[0];
  const tab = within?.tab ?? screen.path;

  useEffect(() => {
    document.title = screen.path === "/" ? "MTM" : `${screen.name}, MTM`;
  }, [screen.path, screen.name]);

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
        {within && (
          <a className="back" href={within.tab} onClick={follow}>
            {within.back}
          </a>
        )}
        <h1 className={screen.path === "/" ? "visually-hidden" : undefined}>{screen.name}</h1>
        {!store.ready ? null : number > 0 ? (
          <LessonScreen key={number} number={number} store={store} askAbout={askAbout} />
        ) : screen.path === "/historique" ? (
          <History store={store} />
        ) : screen.path === "/comptes" ? (
          <Accounts store={store} banks={banks} />
        ) : screen.path === "/long-terme" ? (
          <Plan store={store} askAbout={askAbout} />
        ) : screen.path === "/court-terme" ? (
          <Active store={store} askAbout={askAbout} />
        ) : screen.path === "/assistant" ? (
          <Assistant store={store} chat={chat} />
        ) : screen.path === "/carnet" ? (
          <LogScreen store={store} />
        ) : screen.path === "/reglages" ? (
          <Settings store={store} />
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
