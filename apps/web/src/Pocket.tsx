import type { Pocket as PocketId } from "@mtm/core";

/**
 * Le motif d'une poche : un guilloché de billet de banque dont le rythme dit l'horizon.
 * Presque plat pour la réserve, serré pour le court terme, long et lent pour le long terme.
 */
const WIDTH = 1200;
const HEIGHT = 132;

type Envelope = (t: number) => number;

function wave(line: number, lines: number, cycles: number, amplitude: number, envelope: Envelope) {
  const phase = (line / lines) * Math.PI * 2;
  const points: string[] = [];
  const steps = Math.max(120, cycles * 14);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = HEIGHT / 2 + Math.sin(t * Math.PI * 2 * cycles + phase) * amplitude * envelope(t);
    points.push(`${(t * WIDTH).toFixed(1)} ${y.toFixed(1)}`);
  }
  return `M${points.join("L")}`;
}

const rhythm = {
  // Une eau calme : le montant ne doit pas bouger.
  reserve: { cycles: 8, lines: 5, envelope: () => 0.16 },
  // Des battements qui montent et retombent.
  court: { cycles: 30, lines: 7, envelope: (t: number) => 0.55 + 0.45 * Math.sin(t * Math.PI * 10 + 1) },
  // Une ampleur qui grandit avec le temps.
  long: { cycles: 3, lines: 16, envelope: (t: number) => 0.2 + 0.8 * t ** 1.4 },
};
const paths = Object.fromEntries(
  Object.entries(rhythm).map(([k, { cycles, lines, envelope }]) => [
    k,
    Array.from({ length: lines }, (_, i) => wave(i, lines, cycles, HEIGHT / 2 - 4, envelope)).join(""),
  ]),
);

export function Pocket(props: { horizon: PocketId; name: string; purpose: string; state: string }) {
  return (
    <article className={`pocket pocket-${props.horizon}`}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d={paths[props.horizon]} />
      </svg>
      <div className="pocket-text">
        <h2>{props.name}</h2>
        <p>{props.purpose}</p>
        <p className="pocket-state">{props.state}</p>
      </div>
    </article>
  );
}
