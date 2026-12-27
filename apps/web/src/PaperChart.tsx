import type { Paper } from "@mtm/core";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { compact, day, round, shortDay } from "./format.ts";

const [TOP, BOTTOM, LEFT, RIGHT] = [12, 28, 64, 12];

/** Portefeuille fictif en plein, fonds de référence en pointillé. L'axe ne part pas de zéro : il est gradué, et la légende le dit. */
export function PaperChart({ days }: { days: Paper["days"] }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState<number | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  const height = width < 480 ? 160 : 220;
  const values = days.flatMap((d) => [d.value, ...(d.reference === null ? [] : [d.reference])]);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const step = [100, 200, 250, 500, 1000, 2000, 2500, 5000].find((s) => s * 3 >= high - low) ?? 10_000;
  const min = Math.floor((low - 1) / step) * step;
  const max = Math.ceil((high + 1) / step) * step;
  const ticks = Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
  const [first, last] = [days[0]!, days.at(-1)!];
  const x = (d: string) => LEFT + ((Date.parse(d) - Date.parse(first.day)) / (Date.parse(last.day) - Date.parse(first.day))) * (width - LEFT - RIGHT);
  const y = (v: number) => TOP + (1 - (v - min) / (max - min)) * (height - TOP - BOTTOM);
  const path = (key: "value" | "reference") => days.flatMap((d) => (d[key] === null ? [] : [`${x(d.day)} ${y(d[key])}`])).join("L");
  const active = index === null ? null : days[Math.min(index, days.length - 1)]!;

  const point = (e: PointerEvent) => {
    const at = e.clientX - frame.current!.getBoundingClientRect().left;
    setIndex(days.reduce((best, d, i) => (Math.abs(x(d.day) - at) < Math.abs(x(days[best]!.day) - at) ? i : best), 0));
  };
  const move = (e: KeyboardEvent) => {
    const current = index ?? days.length - 1;
    const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: days.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setIndex(Math.min(days.length - 1, Math.max(0, next)));
  };

  return (
    <>
      <ul className="legend">
        <li>Ton portefeuille fictif</li>
        {last.reference !== null && <li className="dashed">Fonds monde de référence</li>}
      </ul>
      <div
        ref={frame}
        className="chart"
        role="group"
        tabIndex={0}
        aria-label={`Portefeuille fictif, de ${round(first.value)} le ${day(first.day)} à ${round(last.value)} le ${day(last.day)}. Flèches gauche et droite pour lire chaque séance.`}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => setIndex(null)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setIndex(days.length - 1)}
        onBlur={() => setIndex(null)}
        onKeyDown={move}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            {ticks.map((t) => (
              <g key={t}>
                <line className="grid" x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} />
                <text x={LEFT - 8} y={y(t)} dy="0.32em" textAnchor="end">
                  {step < 1000 ? round(t) : compact(t)}
                </text>
              </g>
            ))}
            <text x={LEFT} y={height - 6}>
              {shortDay(first.day)}
            </text>
            <text x={width - RIGHT} y={height - 6} textAnchor="end">
              {shortDay(last.day)}
            </text>
            {last.reference !== null && <path className="line reference" d={`M${path("reference")}`} />}
            <path className="line" d={`M${path("value")}`} />
            {active && <line className="cross" x1={x(active.day)} x2={x(active.day)} y1={TOP} y2={height - BOTTOM} />}
            <circle cx={x((active ?? last).day)} cy={y((active ?? last).value)} r="5" />
          </svg>
        )}
        <div className={active && y(active.value) < height / 2 ? "tip low" : "tip"} aria-live="polite" hidden={!active} style={active ? { left: Math.min(Math.max(x(active.day), 96), width - 96) } : undefined}>
          {active && (
            <>
              <strong>{round(active.value)}</strong>
              {active.reference !== null && <span>Fonds monde : {round(active.reference)}</span>}
              <span>{day(active.day)}</span>
            </>
          )}
        </div>
      </div>
    </>
  );
}
