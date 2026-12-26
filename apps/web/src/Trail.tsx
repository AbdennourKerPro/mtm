import type { Plan, StepId } from "@mtm/core";

const NAMES: Record<StepId, string> = { dettes: "Dettes", lep: "LEP", reserve: "Réserve", pea: "PEA", investir: "Investir", court: "Court terme" };

/** Le sentier : un point par étape. Les noms n'apparaissent que sur grand écran. */
export function Trail({ steps }: { steps: Plan["steps"] }) {
  const index = steps.findIndex((s) => s.state === "maintenant");
  const done = steps.filter((s) => s.state === "fait").length;
  return (
    <ol className="trail" role="img" aria-label={index < 0 ? `${done} étapes faites sur ${steps.length}` : `Étape ${index + 1} sur ${steps.length} : ${NAMES[steps[index]!.id]}`}>
      {steps.map((s, i) => (
        <li key={s.id} className={[s.state === "fait" ? "done" : s.state === "maintenant" ? "now" : "", i < index || index < 0 ? "walked" : ""].join(" ").trim() || undefined}>
          <span>{NAMES[s.id]}</span>
        </li>
      ))}
    </ol>
  );
}
