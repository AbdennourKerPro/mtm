import { type ReactNode, useEffect } from "react";
import { useInstall } from "./install.ts";
import { Pocket } from "./Pocket.tsx";
import { follow, usePath } from "./router.ts";
import { type SessionState, useSession } from "./session.ts";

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
  {
    path: "/portefeuille",
    name: "Portefeuille",
    empty: "Aucune position pour l’instant",
    next: "Tes positions seront calculées à partir des opérations du journal : quantités, prix de revient, plus ou moins-values, par compte et par poche.",
  },
  {
    path: "/indicateurs",
    name: "Indicateurs",
    empty: "Rien à mesurer pour l’instant",
    next: "Performance, risque et répartition s’afficheront dès que le journal contiendra des opérations et que les cours seront branchés.",
  },
  {
    path: "/plan",
    name: "Plan",
    empty: "Ton plan reste à définir",
    next: "Tu y fixeras ton profil, ta répartition cible, tes versements programmés et le plafond de la poche court terme.",
  },
  {
    path: "/journal",
    name: "Journal",
    empty: "Le journal est vide",
    next: "La saisie et l’import des opérations arrivent à la prochaine étape. Chaque achat, vente, versement ou dividende y sera conservé sans jamais être réécrit.",
  },
  {
    path: "/assistant",
    name: "Assistant",
    empty: "L’assistant n’est pas encore branché",
    next: "Il expliquera tes chiffres et répondra à tes questions. Il ne passera jamais d’ordre à ta place.",
  },
] as const;

export function App() {
  const path = usePath();
  const { state, refresh } = useSession();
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
        <SessionNotice state={state} refresh={refresh} />
        <h1>{screen.name}</h1>
        {"empty" in screen ? (
          <section className="empty">
            <h2>{screen.empty}</h2>
            <p>{screen.next}</p>
          </section>
        ) : (
          <Today state={state} />
        )}
      </main>
    </div>
  );
}

function SessionNotice({ state, refresh }: { state: SessionState; refresh: () => void }) {
  if (state.status === "expiré")
    return (
      <div className="notice" role="alert">
        <p>Ta session a expiré. Reconnecte-toi pour synchroniser.</p>
        <a className="button" href="/api/reconnect">
          Se reconnecter
        </a>
      </div>
    );
  if (state.status === "hors connexion")
    return (
      <div className="notice" role="status">
        <p>Hors connexion. L’application reste utilisable, la synchronisation reprendra au retour du réseau.</p>
      </div>
    );
  if (state.status === "erreur")
    return (
      <div className="notice" role="alert">
        <p>Le serveur ne répond pas correctement.</p>
        <button type="button" onClick={refresh}>
          Réessayer
        </button>
      </div>
    );
  return null;
}

function Today({ state }: { state: SessionState }) {
  return (
    <>
      <div className="pockets">
        <Pocket
          horizon="court"
          name="Court terme"
          purpose="Des gains rapides, avec un risque plafonné."
          state="Aucune opération"
        />
        <Pocket
          horizon="long"
          name="Long terme"
          purpose="Un patrimoine qui se construit par versements réguliers."
          state="Aucune opération"
        />
      </div>
      <Device state={state} />
    </>
  );
}

const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

function Device({ state }: { state: SessionState }) {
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
