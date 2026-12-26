import { RULES, type StepId } from "@mtm/core";
import { type ReactNode, useState } from "react";
import { AccountForm } from "./AccountForm.tsx";
import { day, percent, round } from "./format.ts";
import { Lexicon, Term } from "./Lexicon.tsx";
import { Platforms } from "./Platforms.tsx";
import { ProfileForm } from "./ProfileForm.tsx";
import type { Snapshot } from "./store.ts";
import { type PlanView, usePlan } from "./usePlan.ts";

export const months = (n: number) => (n === 1 ? "un mois" : `${n} mois`);
const external = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noreferrer">
    {text}
  </a>
);

export const stepTitle = ({ plan, profile }: PlanView, id: StepId): string =>
  ({
    dettes: "Rembourse d’abord tes crédits chers",
    lep: plan.lep === "éligible" ? "Ouvre un LEP" : "Vérifie si tu as droit au LEP",
    reserve: `Mets ${round(plan.cushionTarget)} de côté`,
    pea: "Ouvre un PEA",
    investir: plan.monthlyEquity > 0 ? `Investis ${round(plan.monthlyEquity)} par mois` : "Investis chaque mois",
    court: profile.horizon === "court" ? "Pas de poche court terme" : "Le court terme, en dernier",
  })[id];

function StepText({ view, id }: { view: PlanView; id: StepId }): ReactNode {
  const { plan, reserves, profile } = view;
  switch (id) {
    case "dettes":
      return <p>Un crédit à la consommation ou un découvert coûte en général plus cher que ce qu’un placement rapporte. Le rembourser est ton meilleur placement.</p>;
    case "lep":
      return (
        <>
          <p>
            Le <Term word="LEP" /> rapporte {percent(RULES.lep.rate)}, contre {percent(RULES.livretA.rate)} pour le <Term word="Livret A" />, avec la même
            sécurité. Tu peux y mettre jusqu’à {round(RULES.lep.ceiling)}. C’est le meilleur endroit pour ta réserve.
          </p>
          <p className="hint">
            {plan.lep === "éligible"
              ? "D’après ton revenu fiscal, tu y as droit. Demande-le à ta banque, puis ajoute-le dans tes comptes."
              : "Ajoute ton revenu fiscal de référence dans ta situation pour le savoir tout de suite."}{" "}
            Plafonds de métropole, {external("https://www.service-public.gouv.fr/particuliers/vosdroits/F2367", "service-public.gouv.fr")}.
          </p>
        </>
      );
    case "reserve":
      return (
        <>
          <p>
            C’est {months(plan.cushionMonths)} de dépenses, pour encaisser une panne ou une perte de revenus sans vendre tes placements au mauvais moment. Garde
            cette somme sur un livret.
          </p>
          <progress value={Math.min(reserves.savings, plan.cushionTarget)} max={plan.cushionTarget || 1} aria-label="Réserve constituée" />
          <p className="hint">
            {round(reserves.savings)} sur tes livrets.{" "}
            {plan.cushionMissing === 0
              ? "Ta réserve est complète."
              : plan.monthsToCushion === null
                ? `Il manque ${round(plan.cushionMissing)}.`
                : `Il manque ${round(plan.cushionMissing)}, soit environ ${months(plan.monthsToCushion)} en y mettant tout ce qui te reste.`}
          </p>
        </>
      );
    case "pea":
      return (
        <>
          <p>
            Le <Term word="PEA" /> est l’enveloppe la plus avantageuse pour investir en actions sur la durée. Son compteur de cinq ans démarre au premier
            versement, donc tu peux l’ouvrir tôt avec une petite somme.
          </p>
          <p className="hint">
            Un seul par personne : compare avant de choisir. Règles :{" "}
            {external("https://www.service-public.gouv.fr/particuliers/vosdroits/F2385", "service-public.gouv.fr")}.
          </p>
        </>
      );
    case "investir":
      return (
        <>
          <p>
            Chaque mois, à date fixe, achète le même <Term word="ETF" /> diversifié sur le monde entier. Tu n’as pas à deviner le bon moment ni la bonne
            entreprise. {plan.monthlySafe > 0 && `Les ${round(plan.monthlySafe)} restants vont sur un livret.`}
          </p>
          <p className="hint">
            Sa valeur peut baisser de 30 % ou plus et mettre des années à remonter.{" "}
            {profile.horizon === "moyen" ? "Avec un besoin dans 5 à 8 ans, MTM limite les actions à la moitié." : "N’y mets que l’argent dont tu te passeras plus de huit ans."}
          </p>
        </>
      );
    case "court":
      return (
        <>
          <p>
            {plan.shortTermCap > 0
              ? `Tu peux y consacrer ${round(plan.shortTermCap)} au plus, soit 5 % de ce que tu as placé. Considère cet argent comme perdu d’avance.`
              : "Cette poche reste fermée tant que ta réserve n’est pas complète et que tu n’as pas commencé à investir à long terme."}
          </p>
          <p className="hint">
            Sur quatre ans, 89 % des particuliers suivis par l’Autorité des marchés financiers ont perdu de l’argent en <Term word="Trading">trading</Term> sur
            les devises et les contrats à effet de levier, 10 887 € en moyenne (2009 à 2013,{" "}
            {external(
              "https://www.moneyvox.fr/bourse/actualites/47908/cfd-forex-10.000-euros-de-perte-moyenne-pour-les-boursicoteurs-francais",
              "MoneyVox",
            )}
            ).
          </p>
        </>
      );
  }
}

const STATE = { fait: "Fait", maintenant: "À faire maintenant", ensuite: "Ensuite", déconseillé: "Pas encore" } as const;
const HORIZON = { court: "Dans moins de 5 ans", moyen: "Dans 5 à 8 ans", long: "Dans plus de 8 ans" } as const;

export function Plan({ store }: { store: Snapshot }) {
  const [open, setOpen] = useState<"profile" | "lep" | "pea" | null>(null);
  const view = usePlan(store);
  const now = view?.plan.steps.findIndex((s) => s.state === "maintenant") ?? -1;
  const stale = new Date().toLocaleDateString("sv-SE") > RULES.livretA.until;

  return (
    <>
      {!view ? (
        <section className="empty">
          <h2>Par où commencer, avec tes chiffres</h2>
          <p>Réponds à quelques questions. MTM calcule la réserve qu’il te faut, ce que tu peux investir chaque mois et dans quel ordre avancer.</p>
          <div className="actions">
            <button type="button" onClick={() => setOpen("profile")}>
              Décrire ma situation
            </button>
          </div>
          <p className="hint">Tes réponses restent dans ta base privée et sur tes appareils.</p>
        </section>
      ) : (
        <div className="layout plan">
          <aside>
            <section className="situation">
              <h2>Ta situation</h2>
              <p className="lead">
                {view.plan.overspending
                  ? "Tes dépenses dépassent tes revenus. Commence par là : rien à placer tant que le mois ne s’équilibre pas."
                  : view.plan.capacity === 0
                    ? "Il ne te reste rien en fin de mois pour l’instant. Même 20 € libérés suffisent pour démarrer ta réserve."
                    : `Il te reste environ ${round(view.plan.capacity)} par mois.`}
              </p>
              <dl>
                <dt>Revenus par mois</dt>
                <dd>{round(view.profile.income)}</dd>
                <dt>Dépenses par mois</dt>
                <dd>{round(view.profile.expenses)}</dd>
                <dt>Besoin de l’argent placé</dt>
                <dd>{HORIZON[view.profile.horizon]}</dd>
              </dl>
              <div className="actions">
                <button type="button" className="quiet" onClick={() => setOpen("profile")}>
                  Modifier ma situation
                </button>
              </div>
            </section>
            <Lexicon />
          </aside>
          <div className="path">
            <ol className="steps">
              {view.plan.steps.map((s, i) => (
                <li key={s.id} className={[s.state === "fait" ? "done" : s.state === "maintenant" ? "now" : "", i < now || now < 0 ? "walked" : ""].join(" ").trim() || undefined}>
                  <details key={s.state} open={s.state === "maintenant"}>
                    <summary>
                      <div>
                        <h2>{stepTitle(view, s.id)}</h2>
                        <span className="state">{STATE[s.state]}</span>
                      </div>
                    </summary>
                    <div>
                      <StepText view={view} id={s.id} />
                      {(s.id === "lep" || s.id === "pea") && s.state !== "fait" && (
                        <button type="button" className="quiet" onClick={() => setOpen(s.id as "lep" | "pea")}>
                          {s.id === "lep" ? "J’ai un LEP" : "J’ai un PEA"}
                        </button>
                      )}
                      {s.id === "pea" && <Platforms />}
                    </div>
                  </details>
                </li>
              ))}
            </ol>
            <p className="hint">
              MTM applique des règles générales à tes chiffres, ce n’est pas un conseil personnalisé d’un professionnel agréé. Taux relevés le{" "}
              {day(RULES.checkedOn)}.{stale && " Le taux du Livret A a pu changer depuis : vérifie-le."}
            </p>
          </div>
        </div>
      )}
      {!view && <Lexicon />}
      {open === "profile" && <ProfileForm profile={store.profile} onClose={() => setOpen(null)} />}
      {(open === "lep" || open === "pea") && <AccountForm envelope={open === "lep" ? "LEP" : "PEA"} onClose={() => setOpen(null)} />}
    </>
  );
}
