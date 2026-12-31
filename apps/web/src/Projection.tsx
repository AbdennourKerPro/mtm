import { addMonths, BAD_YEAR, computePortfolio, HYPOTHESES, observedPace, project, type Projection, splitOf, YEARS } from "@mtm/core";
import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { holdsInvesting } from "./Aside.tsx";
import { compact, monthOf, percent, round } from "./format.ts";
import { follow } from "./router.ts";
import type { Snapshot } from "./store.ts";
import { type PlanView, usePlan } from "./usePlan.ts";
import { scale } from "./WealthChart.tsx";

type Pace = "observé" | "plan";
const today = () => new Date().toLocaleDateString("sv-SE");
/** À la centaine : une projection au centime ferait croire à une promesse. */
const rough = (v: number) => round(Math.round(v / 100) * 100);
const inMonth = (n: number) => `En ${monthOf(addMonths(today(), n))}`;

/** Le rythme constaté sur les comptes s'il est connu, sinon celui du plan. */
function useProjections(store: Snapshot) {
  const view = usePlan(store);
  return useMemo(() => {
    if (!view || store.accounts.length === 0) return null;
    const inputs = { accounts: store.accounts, portfolio: computePortfolio(store.events, store.quotes), plan: view.plan, rules: view.rules };
    const pace = observedPace(store.advice?.flows ?? null);
    return { pace, observed: pace === null ? null : project(inputs, pace), plan: project(inputs, view.plan.capacity) };
  }, [view, store.accounts, store.events, store.quotes, store.advice?.flows]);
}

/** Accueil : les prochaines dates, et une fourchette à cinq ans. */
export function Ahead({ store }: { store: Snapshot }) {
  const both = useProjections(store);
  const p = both?.observed ?? both?.plan;
  const view = usePlan(store);
  if (!both || !p) return null;
  const waits = view !== null && holdsInvesting(view.plan);
  const five = p.points[60]!;
  const range = five.high - five.low >= 100;
  return (
    <section className="ahead">
      <h2>{both.observed ? "Si tu continues ainsi" : "Si tu suis ton plan"}</h2>
      <dl>
        {p.cushion !== null && p.cushion > 0 && (
          <div>
            <dt>{inMonth(p.cushion)}</dt>
            <dd>Réserve complète</dd>
          </div>
        )}
        {!waits && p.invest !== null && p.invest > 0 && (
          <div>
            <dt>{inMonth(p.invest)}</dt>
            <dd>Premier versement à long terme</dd>
          </div>
        )}
        <div>
          <dt>Dans 5 ans</dt>
          <dd>{range ? `Entre ${rough(five.low)} et ${rough(five.high)}` : `Environ ${rough(five.low)}`}</dd>
        </div>
      </dl>
      <p className="hint">
        En mettant {round(p.monthly)} de côté chaque mois{both.observed ? ", comme ces derniers temps" : ""}{waits ? ", et en reprenant dès maintenant ce que tu as mis de côté dans ton parcours" : ""}. C’est un calcul, pas une prévision.{" "}
        <a href="/long-terme/projection" onClick={follow}>
          Voir les hypothèses
        </a>
      </p>
    </section>
  );
}

/** Long terme : le même calcul, avec ses hypothèses, à un, cinq et dix ans. */
export function Future({ store }: { store: Snapshot }) {
  const both = useProjections(store);
  const [chosen, setChosen] = useState<Pace | null>(null);
  if (!both) return null;
  const pace: Pace = chosen ?? (both.observed ? "observé" : "plan");
  const p = pace === "observé" ? both.observed : both.plan;
  const choice = both.observed && both.plan && both.observed.monthly !== both.plan.monthly;
  if (!p) return null;
  const invests = p.points.at(-1)!.placed > 0;
  const placed = p.points[60]!.placed;
  return (
    <section className="future">
      <h2>Où ça peut te mener</h2>
      {choice && (
        <div className="ranges" role="group" aria-label="Rythme d’épargne">
          {(["observé", "plan"] as const).map((x) => (
            <button key={x} type="button" className={x === pace ? undefined : "quiet"} aria-pressed={x === pace} onClick={() => setChosen(x)}>
              {x === "observé" ? "À ton rythme" : "Selon ton plan"}
            </button>
          ))}
        </div>
      )}
      <p>
        {pace === "observé" ? `Tu mets environ ${round(p.monthly)} de côté par mois ces derniers temps.` : `Ton plan prévoit de mettre ${round(p.monthly)} de côté par mois.`}
        {both.pace !== null && both.pace <= 0 && " Ces derniers mois, tu n’as rien mis de côté."} Voici ton total si ça dure.
      </p>
      <FutureChart projection={p} invests={invests} />
      <table>
        <thead>
          <tr>
            <th scope="col">{invests ? "Si les actions rapportent" : "Livrets"}</th>
            {invests ? (["low", "mid", "high"] as const).map((h) => <th key={h} scope="col">{percent(HYPOTHESES[h])} par an</th>) : <th scope="col">Total</th>}
          </tr>
        </thead>
        <tbody>
          {YEARS.map((y) => {
            const at = p.points[12 * y]!;
            return (
              <tr key={y}>
                <th scope="row">{y === 1 ? "Dans 1 an" : `Dans ${y} ans`}</th>
                {invests ? (
                  (["low", "mid", "high"] as const).map((h) => (
                    <td key={h} data-label={`Actions à ${percent(HYPOTHESES[h])} par an`}>
                      {rough(at[h])}
                    </td>
                  ))
                ) : (
                  <td data-label="Total">{rough(at.low)}</td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {invests && (
        <p>
          Ce sont trois hypothèses, pas des probabilités, et le résultat peut être plus bas. {placed >= 100 && `Dans 5 ans, tu aurais environ ${rough(placed)} en actions : une année à −${BAD_YEAR * 100} % en retirerait ${rough(placed * BAD_YEAR)}. C’est déjà arrivé.`}
        </p>
      )}
      <p className="hint">
        Livrets comptés à leur taux d’aujourd’hui, si ce taux ne change pas.{p.capped && " Ce qui dépasse leur plafond est compté sans intérêts."} Tes comptes courants, devises et court terme sont laissés tels quels. Ni impôts, ni frais, ni
        hausse des prix.
      </p>
    </section>
  );
}

const TOP = 12;
const BOTTOM = 28;
const LEFT = 56;
const RIGHT = 12;
/** La zone va de l'hypothèse basse à la haute, le trait suit celle du milieu. */
function FutureChart({ projection: { points }, invests }: { projection: Projection; invests: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [month, setMonth] = useState<number | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);
  const HEIGHT = width < 480 ? 180 : 240;
  const end = points.length - 1;
  const last = points[end]!;
  const ticks = scale(points.flatMap((p) => [p.low, p.high]));
  const [min, max] = [ticks[0]!, ticks.at(-1)!];
  const x = (m: number) => LEFT + (m / end) * (width - LEFT - RIGHT);
  const y = (v: number) => TOP + (1 - (v - min) / (max - min)) * (HEIGHT - TOP - BOTTOM);
  const path = (key: "low" | "mid" | "high", list = points) => list.map((p) => `${x(p.month)} ${y(p[key])}`).join("L");
  const active = month === null ? null : points[month]!;
  const shown = active ?? last;
  const clamp = (m: number) => Math.min(end, Math.max(0, m));
  const point = (e: PointerEvent) => setMonth(clamp(Math.round(((e.clientX - frame.current!.getBoundingClientRect().left - LEFT) / (width - LEFT - RIGHT)) * end)));
  const move = (e: KeyboardEvent) => {
    const at = month ?? end;
    const next = { ArrowLeft: at - 6, ArrowRight: at + 6, Home: 0, End: end }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setMonth(clamp(next));
  };
  return (
    <>
      <div
        ref={frame}
        className="chart"
        role="group"
        tabIndex={0}
        aria-label={`Projection sur dix ans, de ${rough(points[0]!.mid)} aujourd’hui à ${invests ? `une fourchette de ${rough(last.low)} à ${rough(last.high)}` : `environ ${rough(last.low)}`}. Flèches gauche et droite pour avancer de six mois.`}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => setMonth(null)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setMonth(end)}
        onBlur={() => setMonth(null)}
        onKeyDown={move}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true">
            {ticks.map((t) => (
              <g key={t}>
                <line className={t === 0 ? "axis" : "grid"} x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} />
                <text x={LEFT - 8} y={y(t)} dy="0.32em" textAnchor="end">
                  {compact(t)}
                </text>
              </g>
            ))}
            {[0, 60, 120].map((m) => (
              <text key={m} x={x(m)} y={HEIGHT - 6} textAnchor={m === 0 ? "start" : m === end ? "end" : "middle"}>
                {m === 0 ? "Aujourd’hui" : `${m / 12} ans`}
              </text>
            ))}
            {invests && <path className="area" d={`M${path("high")}L${path("low", points.toReversed())}Z`} />}
            <path className="line" d={`M${path("mid")}`} />
            {active && <line className="cross" x1={x(active.month)} x2={x(active.month)} y1={TOP} y2={HEIGHT - BOTTOM} />}
            <circle cx={x(shown.month)} cy={y(shown.mid)} r="5" />
          </svg>
        )}
        <div className={active && y(active.high) < HEIGHT / 2 ? "tip low" : "tip"} aria-live="polite" hidden={!active} style={active ? { left: Math.min(Math.max(x(active.month), 96), width - 96) } : undefined}>
          {active && (
            <>
              <strong>{active.high - active.low >= 100 ? `${rough(active.low)} à ${rough(active.high)}` : rough(active.mid)}</strong>
              <span>{active.month === 0 ? "Aujourd’hui" : monthOf(addMonths(today(), active.month))}</span>
            </>
          )}
        </div>
      </div>
      {invests && (
        <p className="hint">
          Trait : actions à {percent(HYPOTHESES.mid)} par an. Zone : entre {percent(HYPOTHESES.low)} et {percent(HYPOTHESES.high)}.
        </p>
      )}
    </>
  );
}

/** La part visée et la vraie, côte à côte, une fois les placements commencés. */
export function Split({ view }: { view: PlanView }) {
  const split = splitOf(view.plan, view.reserves);
  if (!split) return null;
  const gap = split.actual - split.target;
  return (
    <section className="split">
      <h2>Ta répartition</h2>
      <p>Part de tes placements dans ton épargne, sans compter ta réserve.</p>
      <dl>
        {(
          [
            ["Aujourd’hui", split.actual],
            ["Visée par ton plan", split.target],
          ] as const
        ).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{percent(value)}</dd>
            <progress value={value} max={100} aria-label={name} />
          </div>
        ))}
      </dl>
      <p className="hint">
        {Math.abs(gap) <= 10
          ? "Tu es proche de ton plan : continue comme ça."
          : gap > 0
            ? "Mets tes prochains versements sur un livret, sans rien vendre, pour revenir vers ton plan."
            : "Oriente tes prochains versements vers tes placements, petit à petit."}{" "}
        Placements comptés à leur valeur du jour quand MTM la connaît, sinon au prix d’achat.
      </p>
    </section>
  );
}
