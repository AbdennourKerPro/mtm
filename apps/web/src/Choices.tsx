import { fiveYears, fundRows, type GestureId, gesturePath, PLATFORM_NAMES, WAYS } from "@mtm/core";
import { useState } from "react";
import { day, round } from "./format.ts";
import { ProfileForm } from "./ProfileForm.tsx";
import { follow } from "./router.ts";
import type { Snapshot } from "./store.ts";
import type { PlanView } from "./usePlan.ts";

const HORIZON = { court: "Dans moins de 5 ans", moyen: "Dans 5 à 8 ans", long: "Dans plus de 8 ans" } as const;

/** Tout ce que la personne a fixé, au même endroit. */
export function MyChoices({ view, store }: { view: PlanView; store: Snapshot }) {
  const [open, setOpen] = useState(false);
  const { plan, profile, choices, path } = view;
  const invests = path.steps.some((s) => s.id === "investir");
  const fund = fundRows(store.advice?.comparison ?? null).find((f) => f.isin === choices.fund)?.name ?? choices.fund;
  const lines: { id: GestureId; name: string; value: string | null }[] = [
    { id: "facon", name: "Qui choisit tes placements", value: choices.way && WAYS[choices.way].name },
    { id: "plateforme", name: "Plateforme", value: choices.platform && PLATFORM_NAMES[choices.platform] },
    { id: "fonds", name: "Fonds", value: fund },
    { id: "versement", name: "Jour du versement", value: choices.day === null ? null : choices.day === 1 ? "Le 1er du mois" : `Le ${choices.day} du mois` },
    { id: "fonds", name: "Si ton fonds baisse beaucoup", value: choices.fall && `« ${choices.fall} »` },
  ];
  const five = fiveYears(store.accounts.find((a) => a.envelope === "PEA") ?? null, choices);
  return (
    <div className="choices">
      <section className="situation">
        <h2>Ta situation</h2>
        <p className="lead">
          {plan.overspending
            ? "Tes dépenses dépassent tes revenus. Commence par là : rien à placer tant que le mois ne s’équilibre pas."
            : plan.capacity === 0
              ? "Il ne te reste rien en fin de mois pour l’instant. Même 20 € libérés suffisent pour démarrer ta réserve."
              : `Il te reste environ ${round(plan.capacity)} par mois.`}
        </p>
        <dl>
          <dt>Revenus par mois</dt>
          <dd>{round(profile.income)}</dd>
          <dt>Dépenses par mois</dt>
          <dd>{round(profile.expenses)}</dd>
          <dt>Besoin de l’argent placé</dt>
          <dd>{HORIZON[profile.horizon]}</dd>
        </dl>
        <div className="actions">
          <button type="button" className="quiet" onClick={() => setOpen(true)}>
            Modifier ma situation
          </button>
        </div>
      </section>
      <section className="fixed">
        <h2>Ton PEA</h2>
        {invests ? (
          <ul>
            {lines.map((l) => (
              <li key={l.name}>
                <span>
                  {l.name}
                  <strong>{l.value ?? "Pas encore décidé"}</strong>
                </span>
                <a href={gesturePath(l.id)} onClick={follow} aria-label={`${l.value ? "Changer" : "Choisir"} : ${l.name}`}>
                  {l.value ? "Changer" : "Choisir"}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p>Avec un besoin d’argent dans moins de cinq ans, ton plan reste sur des livrets : il n’y a rien à choisir ici.</p>
        )}
        {invests && five && <p>Ton PEA {five > new Date().toLocaleDateString("sv-SE") ? "aura" : "a eu"} 5 ans le {day(five)}.</p>}
        {invests && choices.platform && (
          <p className="hint">Changer de plateforme après l’ouverture passe par un transfert : il garde la date de ton PEA, et ses frais sont plafonnés à 150 €. Fermer un PEA pour en rouvrir un autre remet les cinq ans à zéro.</p>
        )}
      </section>
      {open && <ProfileForm profile={profile} onClose={() => setOpen(false)} />}
    </div>
  );
}
