import { GESTURE_NAMES, type GestureId, type PathStep, type Plan, type StepId } from "@mtm/core";
import { useLayoutEffect, useState } from "react";

export interface TrailPoint {
  name: string;
  state: "fait" | "maintenant" | "ensuite";
}
export interface TrailData {
  /** Sous quel nom l'appareil retient les points déjà vus. */
  id: string;
  points: TrailPoint[];
}
const NAMES: Record<StepId, string> = { dettes: "Dettes", lep: "LEP", reserve: "Réserve", pea: "PEA", investir: "Investir" };
export const planTrail = (plan: Plan): TrailData => ({ id: "long", points: plan.steps.map((s) => ({ name: NAMES[s.id], state: s.state })) });
/** Les gestes d'une étape. Celui qu'on regarde est marqué, même s'il est déjà fait. */
export const gestureTrail = (step: PathStep, shown: GestureId): TrailData => ({
  id: step.id,
  points: step.gestures.map((g) => ({ name: GESTURE_NAMES[g.id], state: g.id === shown ? "maintenant" : g.done ? "fait" : "ensuite" })),
});

/** Les étapes franchies depuis la dernière visite sur cet appareil : leur point se remplit sous les yeux, une seule fois. */
function useCrossed({ id, points }: TrailData) {
  const [crossed, setCrossed] = useState<string[]>([]);
  const done = points.flatMap((p) => (p.state === "fait" ? [p.name] : [])).join("|");
  useLayoutEffect(() => {
    const key = `mtm-sentier-${id}`;
    const seen = localStorage.getItem(key)?.split("|");
    const fresh = seen ? done.split("|").filter((name) => name && !seen.includes(name)) : [];
    if (fresh.length > 0) setCrossed(fresh);
    localStorage.setItem(key, done);
  }, [id, done]);
  return crossed;
}

/** Le sentier : un point par étape. Les noms n'apparaissent que sur grand écran. */
export function Trail(trail: TrailData) {
  const { points } = trail;
  const crossed = useCrossed(trail);
  const index = points.findIndex((s) => s.state === "maintenant");
  const done = points.filter((s) => s.state === "fait").length;
  return (
    <ol className="trail" role="img" aria-label={index < 0 ? `${done} étapes faites sur ${points.length}` : `Étape ${index + 1} sur ${points.length} : ${points[index]!.name}`}>
      {points.map((s, i) => (
        <li
          key={s.name}
          className={
            [s.state === "fait" ? "done" : s.state === "maintenant" ? "now" : "", i < index || index < 0 ? "walked" : "", crossed.includes(s.name) && s.state === "fait" ? "crossed" : ""]
              .filter(Boolean)
              .join(" ") || undefined
          }
        >
          <span>{s.name}</span>
        </li>
      ))}
    </ol>
  );
}
