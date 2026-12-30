import { type Choices, daysBetween, FALL_LIMIT, monthCard, type MonthCard as Card, type MonthPart, RHYTHM, splitAdvice, yearReview } from "@mtm/core";
import { useMemo, useState } from "react";
import { Field } from "./Form.tsx";
import { day, monthOf, price, round } from "./format.ts";
import { ProfileForm } from "./ProfileForm.tsx";
import { follow } from "./router.ts";
import { saveChoices, type Snapshot } from "./store.ts";
import type { PlanView } from "./usePlan.ts";

const today = () => new Date().toLocaleDateString("sv-SE");
export const useMonthCard = (view: PlanView, store: Snapshot) =>
  useMemo(() => monthCard({ ...view.context, accounts: store.accounts, events: store.events, flows: store.advice?.flows ?? null, today: today() }), [view, store.accounts, store.events, store.advice?.flows]);

/** « Ton versement de janvier ». */
export const monthTitle = (card: Card) => {
  const name = monthOf(`${card.month}-01`).split(" ")[0]!;
  return `Ton versement ${/^[ao]/.test(name) ? "d’" : "de "}${name}`;
};
export const monthText = (card: Card) => {
  const on = day(card.day);
  if (card.done) return "C’est fait, rien d’autre à prévoir.";
  if (card.fund?.state === "noté") return card.safe?.state === "à faire" ? "Ton achat est noté. Il reste la part à mettre à l’abri." : "Ton achat est noté, pour moins que prévu. Tu peux compléter, ou reprendre le mois prochain.";
  if (card.fund?.state === "vu") return "MTM a vu ton virement. Une fois l’achat passé, note-le.";
  const wait = daysBetween(today(), card.day);
  if (card.automatic) return wait > 0 ? `Si ton achat est programmé, rien à faire. MTM vérifiera après le ${on}.` : "Si ton achat est programmé, il devrait bientôt apparaître chez ta plateforme. Note-le quand il est passé.";
  return wait > 0 ? `Prévu le ${on}.` : wait === 0 ? "C’est aujourd’hui." : `Prévu le ${on}. Il est encore temps.`;
};

function Part({ name, part }: { name: string; part: MonthPart }) {
  const { state, seen, amount, on } = part;
  const status =
    state === "noté"
      ? `Achat noté : ${round(seen)}`
      : state === "vu"
        ? `Virement vu${on ? ` le ${day(on)}` : ""}`
        : state === "invisible"
          ? "À vérifier toi-même : MTM ne lit pas tes mouvements"
          : seen > 0
            ? `${round(seen)} vus, il manque ${round(amount - seen)}`
            : "À faire";
  return (
    <li className={state === "noté" || state === "vu" ? "ok" : undefined}>
      <span>
        {name}
        <small>{status}</small>
      </span>
      <strong>{round(amount)}</strong>
    </li>
  );
}
/** Les deux parts du mois et où elles en sont. */
export const MonthParts = ({ card }: { card: Card }) => (
  <ul className="parts">
    {card.fund && <Part name="Vers ton fonds" part={card.fund} />}
    {card.safe && <Part name={`Vers ${card.safe.book}`} part={card.safe} />}
  </ul>
);

export function MonthSection({ view, store }: { view: PlanView; store: Snapshot }) {
  const card = useMonthCard(view, store);
  if (!card) return null;
  return (
    <section className="month-card">
      <h2>{monthTitle(card)}</h2>
      <p>{monthText(card)}</p>
      <MonthParts card={card} />
    </section>
  );
}

/** Décider à froid de ce qu'on fera quand le fonds baissera. */
export function FallPlan({ choices }: { choices: Choices }) {
  const [saved, setSaved] = useState(false);
  return (
    <section className="ahead-of">
      <h2>Et si ton fonds baisse beaucoup ?</h2>
      <p>En Bourse, une baisse de 30 % ou plus est déjà arrivée plusieurs fois. Décide maintenant, à froid, de ce que tu feras. MTM te rappellera ta phrase ce jour-là.</p>
      <form
        key={choices.fall}
        onSubmit={(e) => {
          e.preventDefault();
          const fall = String(new FormData(e.currentTarget).get("fall")).trim() || null;
          void saveChoices({ ...choices, fall }).then(() => setSaved(true));
        }}
      >
        <Field label="Ta phrase" hint="Par exemple : « Je n’ai pas besoin de cet argent avant dix ans, je garde mon versement. » Elle reste dans MTM, Claude ne la reçoit pas.">
          <textarea name="fall" rows={3} maxLength={FALL_LIMIT} defaultValue={choices.fall ?? ""} />
        </Field>
        <button type="submit" className="quiet">
          Garder ma phrase
        </button>
        {saved && <p role="status">C’est gardé. Tu la retrouveras dans « Mes choix ».</p>}
      </form>
    </section>
  );
}

/** Une fois par an, à la date du premier achat. */
export function YearSection({ view, store }: { view: PlanView; store: Snapshot }) {
  const [open, setOpen] = useState(false);
  const review = useMemo(() => yearReview({ ...view.context, accounts: store.accounts, events: store.events, today: today() }), [view, store.accounts, store.events]);
  if (!review) return null;
  const { split } = review;
  return (
    <details className="year" open={daysBetween(review.on, today()) <= RHYTHM.review}>
      <summary>Ton bilan de l’année</summary>
      <div>
        <p className="hint">
          Du {day(review.from)} au {day(review.on)}.
        </p>
        <dl>
          <dt>Investi, frais compris</dt>
          <dd>{round(review.invested)}</dd>
          <dt>Mois avec un achat</dt>
          <dd>{review.months} sur 12</dd>
          <dt>Frais notés</dt>
          <dd>{price(review.fees)}</dd>
          {split && (
            <>
              <dt>Part de tes placements</dt>
              <dd>
                {split.actual} %, pour {split.target} % visés
              </dd>
            </>
          )}
        </dl>
        <p className="hint">Les frais annuels du fonds sont déjà retirés de son cours : ils ne sont pas comptés ici.</p>
        {split && <p>{Math.abs(split.actual - split.target) > 10 ? splitAdvice(split) : "Ta répartition est proche de ton plan : continue comme ça."}</p>}
        <p>Tes revenus, tes dépenses ou tes projets ont changé ? Ton plan se recalcule avec ta situation.</p>
        <div className="actions">
          <button type="button" className="quiet" onClick={() => setOpen(true)}>
            Vérifier ma situation
          </button>
          <a href="/long-terme/projection" onClick={follow}>
            Voir ma projection
          </a>
        </div>
      </div>
      {open && <ProfileForm profile={view.profile} onClose={() => setOpen(false)} />}
    </details>
  );
}
