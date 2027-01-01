import { courseOfPath, COURSES, gestureOf, LESSONS, lessonNumber, SCREENS, type ScreenPath } from "@mtm/core";
import { useEffect, useRef } from "react";
import { Accounts } from "./Accounts.tsx";
import { Active } from "./Active.tsx";
import { Assistant } from "./Assistant.tsx";
import { useAssistant } from "./useAssistant.ts";
import { useBanks } from "./useBanks.ts";
import { History } from "./History.tsx";
import { Home } from "./Home.tsx";
import { CoursesScreen } from "./Courses.tsx";
import { CourseScreen, LessonScreen } from "./Lesson.tsx";
import { LogScreen } from "./Log.tsx";
import { Logo } from "./Logo.tsx";
import { LongTerm } from "./Path.tsx";
import { follow, go, usePath } from "./router.ts";
import { Settings } from "./Settings.tsx";
import { type Snapshot, synchronize, useStore } from "./store.ts";

const tabs = [
  { path: "/", icon: "M4.5 11.6a2 2 0 0 1 .7-1.5l5.5-4.8a2 2 0 0 1 2.6 0l5.5 4.8a2 2 0 0 1 .7 1.5V17a2.5 2.5 0 0 1-2.5 2.5h-2v-3a2.5 2.5 0 0 0-5 0v3H7A2.5 2.5 0 0 1 4.5 17z" },
  { path: "/long-terme", icon: "M6 20V5.2c3.7-1.8 7 1.8 11.2.3.5-.2.8 0 .8.5v6.2c0 .5-.2.8-.7 1C13 14.6 9.7 11.2 6 13" },
  { path: "/court-terme", icon: "M4 16.5l4.2-5.2a1 1 0 0 1 1.5-.1l2.4 2.3a1 1 0 0 0 1.5-.2L17 8M14 7.5h3.5V11" },
  { path: "/cours", icon: "M12 7.5C10.3 6 8 5.5 5.5 5.5a1.5 1.5 0 0 0-1.5 1.5v9.5A1.5 1.5 0 0 0 5.5 18c2.5 0 4.8.5 6.5 2 1.7-1.5 4-2 6.5-2a1.5 1.5 0 0 0 1.5-1.5V7a1.5 1.5 0 0 0-1.5-1.5C16 5.5 13.7 6 12 7.5zV20" },
  { path: "/comptes", icon: "M16.5 5H7a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4.5a3 3 0 0 0-3-3H7.5M15.5 13.75h.5" },
] as const;
const BUBBLE = "M12 4.5c4.7 0 8 3 8 7s-3.3 7-8 7c-1 0-2-.1-2.9-.4L5 19.5l.9-3.3C4.7 15 4 13.3 4 11.5c0-4 3.3-7 8-7M9 11.5h.01M12 11.5h.01M15 11.5h.01";
/** Sans onglet : ouverts depuis un autre écran, dont l'onglet reste allumé. */
const PARENTS: Partial<Record<ScreenPath, ScreenPath>> = { "/historique": "/comptes", "/carnet": "/", "/reglages": "/" };
const BACK: Record<ScreenPath, string> = {
  "/": "Retour à l’accueil",
  "/long-terme": "Retour au parcours",
  "/long-terme/choix": "Retour à mes choix",
  "/long-terme/projection": "Retour à la projection",
  "/court-terme": "Retour au court terme",
  "/cours": "Retour aux cours",
  "/comptes": "Retour aux comptes",
  "/historique": "Retour à l’historique",
  "/carnet": "Retour au carnet",
  "/reglages": "Retour aux notifications",
  "/assistant": "",
};
const known = (path: string): ScreenPath => (Object.hasOwn(SCREENS, path) ? (path as ScreenPath) : gestureOf(path) ? "/long-terme" : courseOfPath(path) ? "/cours" : lessonNumber(path) > 0 ? "/court-terme" : "/");
const isLong = (path: string) => known(path).startsWith("/long-terme");
const tabOf = (path: string): ScreenPath => (isLong(path) ? "/long-terme" : (PARENTS[known(path)] ?? known(path)));

export function App() {
  const path = usePath();
  const store = useStore();
  const banks = useBanks(store.sync);
  // L'assistant s'ouvre depuis partout : il garde l'écran d'où l'on vient, et y ramène.
  const last = useRef("/");
  useEffect(() => {
    if (path !== "/assistant") last.current = path;
  }, [path]);
  const asking = path === "/assistant";
  const origin = asking ? last.current : path;
  const chat = useAssistant(origin);
  const askAbout = (question: string) => {
    chat.setDraft(question);
    go("/assistant");
  };
  const number = lessonNumber(path);
  const course = courseOfPath(path);
  const screen = known(path);
  const name = number > 0 ? LESSONS[number - 1]! : course ? COURSES[course] : SCREENS[screen];
  const tab = tabOf(origin);
  const back = asking ? origin : course || number > 0 || PARENTS[screen] ? tab : null;

  useEffect(() => {
    document.title = name === SCREENS["/"] ? "MTM" : `${name}, MTM`;
  }, [name]);

  return (
    <div className="shell">
      <nav aria-label="Écrans">
        <Logo />
        {tabs.map((t) => (
          <a key={t.path} href={t.path} onClick={follow} aria-current={t.path === tab ? (t.path === path ? "page" : "true") : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={t.icon} />
            </svg>
            <span>{SCREENS[t.path]}</span>
          </a>
        ))}
      </nav>
      {!asking && store.ready && (
        <a className="ask" href="/assistant" onClick={follow}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={BUBBLE} />
          </svg>
          <span>Poser une question</span>
        </a>
      )}
      <main>
        <SyncNotice store={store} />
        {back && (
          <a className="back" href={back} onClick={follow}>
            {lessonNumber(back) > 0 ? "Retour à la leçon" : courseOfPath(back) ? "Retour au cours" : gestureOf(back) ? "Retour au geste" : BACK[known(back)]}
          </a>
        )}
        <h1 className={number === 0 && screen === "/" ? "visually-hidden" : undefined}>{isLong(path) ? SCREENS["/long-terme"] : name}</h1>
        {!store.ready ? null : number > 0 ? (
          <LessonScreen key={number} number={number} store={store} askAbout={askAbout} />
        ) : course ? (
          <CourseScreen key={course} id={course} store={store} askAbout={askAbout} />
        ) : screen === "/cours" ? (
          <CoursesScreen store={store} />
        ) : screen === "/historique" ? (
          <History store={store} />
        ) : screen === "/comptes" ? (
          <Accounts store={store} banks={banks} />
        ) : isLong(path) ? (
          <LongTerm store={store} path={path} banks={banks.status?.connections.map((c) => c.bank) ?? []} askAbout={askAbout} />
        ) : screen === "/court-terme" ? (
          <Active store={store} askAbout={askAbout} />
        ) : screen === "/assistant" ? (
          <Assistant store={store} chat={chat} />
        ) : screen === "/carnet" ? (
          <LogScreen store={store} />
        ) : screen === "/reglages" ? (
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
