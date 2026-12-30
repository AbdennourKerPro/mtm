import type { WealthDay } from "@mtm/core";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { compact, day, money, shortDay } from "./format.ts";

const TOP = 12;
const BOTTOM = 28;
const LEFT = 56;
const RIGHT = 12;
const time = (date: string) => Date.parse(date);

/** Des graduations rondes, zéro compris : une petite variation ne doit pas ressembler à un krach. */
export function scale(values: number[]) {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const rough = (high - low || 1) / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  const first = Math.floor(low / step);
  const last = Math.max(first + 1, Math.ceil(high / step));
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

/** La valeur reste la dernière connue jusqu'au relevé suivant : la courbe avance donc par paliers. */
export function WealthChart({ days, names }: { days: WealthDay[]; names: (ids: string[]) => string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  // Plus basse sur téléphone, pour laisser voir la suite de l'écran.
  const HEIGHT = width < 480 ? 160 : 220;
  const first = days[0]!;
  const last = days.at(-1)!;
  const ticks = scale(days.map((d) => d.total.toNumber()));
  const [min, max] = [ticks[0]!, ticks.at(-1)!];
  const span = time(last.date) - time(first.date);
  const x = (date: string) => LEFT + ((time(date) - time(first.date)) / span) * (width - LEFT - RIGHT);
  const y = (v: number) => TOP + (1 - (v - min) / (max - min)) * (HEIGHT - TOP - BOTTOM);
  const line = days.map((d, i) => `${i === 0 ? "M" : "H"}${i === 0 ? `${x(d.date)} ` : `${x(d.date)}V`}${y(d.total.toNumber())}`).join("");
  const active = index === null ? null : days[Math.min(index, days.length - 1)]!;

  // La bulle se range du côté libre, pour ne pas cacher le point qu'elle décrit.
  const low = active !== null && y(active.total.toNumber()) < HEIGHT / 2;

  const point = (e: PointerEvent) => {
    const at = e.clientX - frame.current!.getBoundingClientRect().left;
    // Entre deux relevés, c'est le précédent qui vaut.
    setIndex(Math.max(0, days.findLastIndex((d) => x(d.date) <= at + 4)));
  };
  const move = (e: KeyboardEvent) => {
    const current = index ?? days.length - 1;
    const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: days.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setIndex(Math.min(days.length - 1, Math.max(0, next)));
  };

  return (
    <div
      ref={frame}
      className="chart"
      role="group"
      tabIndex={0}
      aria-label={`Évolution du patrimoine, de ${money(first.total)} le ${day(first.date)} à ${money(last.total)} le ${day(last.date)}. Flèches gauche et droite pour lire chaque relevé.`}
      onPointerMove={point}
      onPointerDown={point}
      onPointerLeave={() => setIndex(null)}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && setIndex(days.length - 1)}
      onBlur={() => setIndex(null)}
      onKeyDown={move}
    >
      {width > 0 && (
        <svg width={width} height={HEIGHT} aria-hidden="true">
          {ticks.map((t) => (
            <g key={t}>
              <line className={t === 0 ? "axis" : "grid"} x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} />
              <text className="amount" x={LEFT - 8} y={y(t)} dy="0.32em" textAnchor="end">
                {compact(t)}
              </text>
            </g>
          ))}
          <text x={LEFT} y={HEIGHT - 6}>
            {shortDay(first.date)}
          </text>
          <text x={width - RIGHT} y={HEIGHT - 6} textAnchor="end">
            {shortDay(last.date)}
          </text>
          <path className="area" d={`${line}V${y(0)}H${x(first.date)}Z`} />
          <path className="line" d={line} />
          {active && <line className="cross" x1={x(active.date)} x2={x(active.date)} y1={TOP} y2={HEIGHT - BOTTOM} />}
          <circle cx={x((active ?? last).date)} cy={y((active ?? last).total.toNumber())} r="5" />
        </svg>
      )}
      <div className={low ? "tip low" : "tip"} aria-live="polite" hidden={!active} style={active ? { left: Math.min(Math.max(x(active.date), 96), width - 96) } : undefined}>
        {active && (
          <>
            <strong>{money(active.total)}</strong>
            <span>{day(active.date)}</span>
            {active.added.length > 0 && <span>Ajouté : {names(active.added)}</span>}
          </>
        )}
      </div>
    </div>
  );
}
