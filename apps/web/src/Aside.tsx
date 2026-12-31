import { addMonths, type Choices, type Plan, STEP_NAMES, type StepId } from "@mtm/core";
import { useState } from "react";
import { Dialog, Field } from "./Form.tsx";
import { day } from "./format.ts";
import { markRead, saveChoices, type Snapshot } from "./store.ts";
import type { PlanView } from "./usePlan.ts";

/** « jusqu’au 30 septembre 2027 », ou « sans date ». */
export const untilText = ({ aside }: Choices, id: StepId) => (aside[id] ? `jusqu’au ${day(aside[id])}` : "sans date");

/** Ce que MTM fait pendant que l'étape attend. */
const MEANWHILE: Record<StepId, string> = {
  dettes: "MTM passe à la suite, mais ne te proposera pas d’investir : pendant ce temps, tes crédits chers continuent de te coûter.",
  lep: "En attendant, ta réserve se remplit sur tes autres livrets. Si tu ouvres un LEP plus tard, tu pourras y déplacer cet argent.",
  reserve: "MTM te montre comment préparer ton PEA, mais ne te proposera pas d’investir tant que ta réserve n’est pas complète.",
  pea: "MTM ne te proposera pas d’investir en attendant. Ton argent reste sur tes livrets et tes comptes.",
  investir: "MTM ne te rappellera plus ton versement du mois. Ce que tu as déjà placé ne change pas.",
};
/** Sans ces étapes, MTM ne propose plus d'investir : ses calculs supposent qu'elles reprennent. */
export const holdsInvesting = (plan: Plan) => plan.steps.some((s) => s.state === "de côté" && s.id !== "lep");
const DELAYS = [1, 3, 6, 9] as const;

/** Pas possible pour l'instant : l'étape attend, et le parcours continue. */
export function AsideButton({ view, store, id }: { view: PlanView; store: Snapshot; id: StepId }) {
  const [open, setOpen] = useState(false);
  const today = new Date().toLocaleDateString("sv-SE");
  const { choices } = view;
  return (
    <div className="actions">
      <button type="button" className="link" onClick={() => setOpen(true)}>
        Mettre cette étape de côté
      </button>
      {open && (
        <Dialog title="Mettre cette étape de côté" onClose={() => setOpen(false)}>
          <p>{MEANWHILE[id]}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const until = String(new FormData(e.currentTarget).get("until")) || null;
              // Ce que le carnet demandait pour cette étape n'est plus à faire.
              const asked = (store.advice?.signals ?? []).filter((s) => !s.readAt && ((s.kind === "reprise" && s.data.step === id) || (s.kind === "lep" && id === "lep")));
              setOpen(false);
              void saveChoices({ ...choices, aside: { ...choices.aside, [id]: until } });
              if (asked.length > 0) void markRead(asked.map((s) => s.key));
            }}
          >
            <Field label="Me la remontrer" hint="Ce jour-là, elle reprend sa place et ton carnet de route te le dit. Tu peux aussi la reprendre avant.">
              <select name="until" defaultValue={addMonths(today, 3)}>
                {DELAYS.map((n) => (
                  <option key={n} value={addMonths(today, n)}>
                    Dans {n} mois, le {day(addMonths(today, n))}
                  </option>
                ))}
                <option value="">Quand je le déciderai</option>
              </select>
            </Field>
            <button type="submit">Mettre de côté</button>
          </form>
        </Dialog>
      )}
    </div>
  );
}

export function Resume({ view: { choices }, id }: { view: PlanView; id: StepId }) {
  const { [id]: _, ...aside } = choices.aside;
  return (
    <div className="actions">
      <button type="button" className="quiet" onClick={() => void saveChoices({ ...choices, aside })}>
        Reprendre cette étape
      </button>
    </div>
  );
}

export const PAUSED = { title: "Ton parcours est en pause", text: "La suite attend ce que tu as mis de côté. Tu n’as rien à faire ici pour l’instant." };
export function Paused({ view }: { view: PlanView }) {
  const { path, choices } = view;
  return (
    <section className="beacon today">
      <h2>{PAUSED.title}</h2>
      <p>{PAUSED.text}</p>
      <ul className="waiting">
        {path.steps.flatMap((s) =>
          s.state === "de côté" ? (
            <li key={s.id}>
              <span>
                {STEP_NAMES[s.id]}, de côté {untilText(choices, s.id)}
              </span>
              <Resume view={view} id={s.id} />
            </li>
          ) : (
            []
          ),
        )}
      </ul>
    </section>
  );
}
