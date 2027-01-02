import {
  type Choices,
  type Comparison,
  COST_YEARS,
  FUND_LIMIT,
  gesturePath,
  HYPOTHESES,
  isIsin,
  LAST_DAY,
  type Plan,
  PLATFORM_NAMES,
  PLATFORM_NOTES,
  type PlatformId,
  rankFunds,
  rankPlatforms,
  SAMPLE,
  type Way,
  wayCost,
  WAYS,
} from "@mtm/core";
import { type ReactNode, useState } from "react";
import { Source } from "./Advice.tsx";
import { Field } from "./Form.tsx";
import { percent, round } from "./format.ts";
import { follow } from "./router.ts";
import { saveChoices } from "./store.ts";

/** Une proposition, ses faits, et un bouton. Les mentions disent un calcul ou un fait, jamais un avis. */
function Option({ title, notes = [], chosen, choose, label, children }: { title: string; notes?: (string | false | null)[]; chosen: boolean; choose?: () => void; label: string; children: ReactNode }) {
  const said = [chosen && "Ton choix", ...notes].filter(Boolean);
  return (
    <li className={chosen ? "chosen" : undefined}>
      {said.length > 0 && <span className="rank">{said.join(", ").replace(/, (.)/g, (_, c: string) => `, ${c.toLowerCase()}`)}</span>}
      <h3>{title}</h3>
      {children}
      {!chosen && choose && (
        <button type="button" className="quiet" onClick={choose}>
          {label}
        </button>
      )}
    </li>
  );
}

const paid = (plan: Plan) => plan.monthlyEquity || SAMPLE;
const basis = (plan: Plan) =>
  `${plan.monthlyEquity ? `les ${round(plan.monthlyEquity)} par mois prévus en actions dans ton plan` : `un exemple de ${round(SAMPLE)} par mois`}, si les placements rapportent ${percent(HYPOTHESES.mid)} par an. C’est une hypothèse, pas une prévision`;

export function WayChoice({ choices, comparison, plan }: { choices: Choices; comparison: Comparison | null; plan: Plan }) {
  return (
    <section className="ranked">
      <h2>Trois façons de faire</h2>
      <p>Frais calculés sur {basis(plan)}.</p>
      <ul>
        {(Object.keys(WAYS) as Way[]).map((id) => {
          const w = WAYS[id];
          const least = wayCost(comparison, id, paid(plan));
          return (
            <Option
              key={id}
              title={w.name}
              chosen={choices.way === id}
              label="Choisir cette façon"
              // Le fonds noté pour une façon n'a plus de sens pour une autre.
              choose={() => void saveChoices({ ...choices, way: id, fund: null })}
            >
              {least && <p className="cost">À partir de {round(least.cost)} de frais sur {COST_YEARS} ans</p>}
              <dl>
                <dt>Qui choisit</dt>
                <dd>{w.who}</dd>
                <dt>Ce qu’il te reste à faire</dt>
                <dd>{w.work}</dd>
                <dt>Frais</dt>
                <dd>{w.fees}</dd>
              </dl>
              {w.sources.map((url) => (
                <Source key={url} url={url} readOn={w.readOn} />
              ))}
            </Option>
          );
        })}
      </ul>
      <p className="hint">Les frais se paient chaque année, même quand la Bourse baisse. Aucune de ces façons ne garantit un gain. Tu pourras changer plus tard.</p>
    </section>
  );
}

function Question({ text, hint, value, no, answer }: { text: string; hint?: string; value: boolean | null; no: string; answer: (v: boolean) => void }) {
  return (
    <fieldset className="question">
      <legend>{text}</legend>
      <div className="ranges">
        {([true, false] as const).map((v) => (
          <button key={String(v)} type="button" className={v === value ? undefined : "quiet"} aria-pressed={v === value} onClick={() => answer(v)}>
            {v ? "Oui" : no}
          </button>
        ))}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </fieldset>
  );
}

/** Ce que les frais ne disent pas de cette plateforme. */
function Notes({ id }: { id: PlatformId }) {
  const note = PLATFORM_NOTES[id];
  if (!note) return null;
  return (
    <details>
      <summary>À savoir avant de choisir</summary>
      <ul className="rules">
        {note.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {note.sources.map((url) => (
        <p key={url}>
          <Source url={url} readOn={note.readOn} />
        </p>
      ))}
    </details>
  );
}

const MINE = { actuelle: "Ta banque", future: "Ta future banque" } as const;

export function PlatformChoice({ choices, comparison, opened, plan, banks, nextBank }: { choices: Choices; comparison: Comparison | null; opened: boolean; plan: Plan; banks: string[]; nextBank: string | null }) {
  const way = choices.way ?? "libre";
  const { kept, out } = rankPlatforms(comparison, { way, monthly: paid(plan), newBank: choices.newBank, auto: choices.auto, banks, nextBank });
  const answered = choices.newBank !== null && (way !== "libre" || choices.auto !== null);
  return (
    <section className="ranked">
      <h2>{way === "libre" ? "Deux questions pour trier" : "Une question pour trier"}</h2>
      <Question text="Ouvrir un compte dans une autre banque te convient ?" value={choices.newBank} no="Non" answer={(newBank) => void saveChoices({ ...choices, newBank })} />
      {way === "libre" && (
        <Question
          text="Tu veux que l’achat se fasse tout seul chaque mois ?"
          hint="Sinon, tu passes l’ordre toi-même une fois par mois, en quelques minutes."
          value={choices.auto}
          no="Peu importe"
          answer={(auto) => void saveChoices({ ...choices, auto })}
        />
      )}
      <h2>Comparer les plateformes</h2>
      <p>
        Frais sur {COST_YEARS} ans, fonds compris, pour {basis(plan)}.
      </p>
      {opened && <p className="hint">Ton PEA est déjà ouvert : en changer passe par un transfert, dont la loi plafonne les frais à 150 €.</p>}
      {way !== "libre" && <p className="hint">Seules restent celles qui proposent « {WAYS[way].name} » dans leur PEA.</p>}
      {kept.length === 0 && <p>Aucune plateforme comparée ne correspond à tes réponses. Change une réponse pour en voir.</p>}
      <ul>
        {kept.map(({ row, cost, min, source, cheapest, tied, mine }) => (
          <Option
            key={row.id}
            title={PLATFORM_NAMES[row.id]}
            notes={[mine && MINE[mine], cheapest && answered && (kept.length === 1 ? "La seule qui correspond à tes réponses" : tied ? "Parmi les moins chères avec tes réponses" : "La moins chère avec tes réponses")]}
            chosen={choices.platform === row.id}
            label={`Choisir ${PLATFORM_NAMES[row.id]}`}
            choose={() => void saveChoices({ ...choices, platform: row.id })}
          >
            <p className="cost">Environ {round(cost)} de frais sur {COST_YEARS} ans</p>
            {way === "libre" ? (
              <p>
                {row.how}
                {min ? ` Achat automatique dès ${round(min)} par mois.` : ""}
              </p>
            ) : (
              <p>
                {percent((way === "maison" ? row.house : row.managed)!.yearly)} de frais par an, dès {round(min ?? 0)}
                {way === "maison" ? " par mois" : " au départ"}.
              </p>
            )}
            {row.account && !mine && <p>Demande d’y ouvrir aussi un compte bancaire.</p>}
            {row.account === undefined && !mine && choices.newBank === false && <p>MTM n’a pas trouvé si un compte bancaire y est obligatoire : vérifie avant d’ouvrir.</p>}
            <Source url={source} readOn={row.readOn} />
            <Notes id={row.id} />
          </Option>
        ))}
      </ul>
      {out.length > 0 && (
        <details>
          <summary>{out.length === 1 ? "Une plateforme écartée" : `${out.length} plateformes écartées`}, et pourquoi</summary>
          <ul className="rules">
            {out.map(({ row, why }) => (
              <li key={row.id}>
                {PLATFORM_NAMES[row.id]} : {why}
                {choices.platform === row.id && " C’est pourtant ton choix actuel."}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="hint">
        Ce tri porte sur les frais, pas sur la qualité du service. À quelques euros près sur {COST_YEARS} ans, MTM les considère à égalité et suit l’ordre alphabétique. Relis la grille tarifaire
        officielle avant d’ouvrir un compte.
      </p>
    </section>
  );
}

export function FundChoice({ choices, comparison, plan }: { choices: Choices; comparison: Comparison | null; plan: Plan }) {
  const [error, setError] = useState("");
  const free = choices.way !== "maison" && choices.way !== "deleguee";
  const ranked = rankFunds(comparison, choices.platform, paid(plan));
  const other = choices.fund !== null && !ranked.some((r) => r.fund.isin === choices.fund);
  const at = choices.platform && PLATFORM_NAMES[choices.platform];
  const form = (
    <form
      key={choices.fund}
      onSubmit={(e) => {
        e.preventDefault();
        const typed = String(new FormData(e.currentTarget).get("fund")).trim();
        const fund = free ? typed.replace(/\s/g, "").toUpperCase() : typed;
        if (free && !isIsin(fund)) return setError("Ce code n’est pas valide. Il a 12 caractères et commence par deux lettres, par exemple FR001400U5Q4.");
        if (!fund) return setError("Écris le nom affiché par ta plateforme.");
        setError("");
        void saveChoices({ ...choices, fund });
      }}
    >
      <Field label={free ? "Code ISIN de ton fonds" : "Nom du fonds ou du profil"} hint={free ? "Il est écrit sur la fiche du fonds, chez ta plateforme." : "Tel que ta plateforme l’affiche."}>
        <input name="fund" defaultValue={other || !free ? (choices.fund ?? "") : ""} maxLength={FUND_LIMIT} required autoComplete="off" />
      </Field>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="quiet">
        {free ? "Garder ce fonds" : "Garder ce nom"}
      </button>
    </form>
  );
  if (!free) return form;
  return (
    <section className="ranked">
      <h2>Comparer les fonds monde</h2>
      {choices.way === null && (
        <p>
          Tu n’as pas encore dit qui choisit tes placements.{" "}
          <a href={gesturePath("facon")} onClick={follow}>
            Le décider d’abord
          </a>
        </p>
      )}
      <p>
        Un fonds monde achète d’un coup plus de mille entreprises, dans une vingtaine de pays. Frais sur {COST_YEARS} ans{at ? ` chez ${at}` : ", sans les frais d’achat"}, pour {basis(plan)}.
      </p>
      {!at && (
        <p>
          Les frais d’achat dépendent de ta plateforme.{" "}
          <a href={gesturePath("plateforme")} onClick={follow}>
            La choisir d’abord
          </a>
        </p>
      )}
      <ul>
        {ranked.map(({ fund: f, cost, deal, cheapest, tied }) => (
          <Option
            key={f.isin}
            title={f.name}
            notes={[cheapest && !tied && (at ? `Le moins cher chez ${at}` : "Le moins cher")]}
            chosen={choices.fund === f.isin}
            label="Choisir ce fonds"
            choose={() => void saveChoices({ ...choices, fund: f.isin })}
          >
            <p className="cost">Environ {round(cost)} de frais sur {COST_YEARS} ans</p>
            <p>
              {percent(f.fee)} par an. Code {f.isin}, indice {f.index}
              {f.size !== null && `, ${f.size.toLocaleString("fr-FR")} millions d’euros`}.
              {f.reinvests !== undefined && (f.reinvests ? " Il réinvestit les dividendes." : " Il verse les dividendes.")}
              {deal && ` Tarif d’achat réduit chez ${at}.`}
            </p>
            <Source url={f.source} readOn={f.readOn} />
          </Option>
        ))}
      </ul>
      <details>
        <summary>Comment les départager</summary>
        <ul className="rules">
          <li>Il est accepté dans un PEA, et ta plateforme le propose sans frais d’achat élevés.</li>
          <li>Son indice couvre bien le monde entier. Le MSCI World suit les pays développés, pas les pays émergents.</li>
          <li>Ses frais annuels : ils sont prélevés chaque année, même quand le fonds baisse.</li>
          <li>Sa taille : au-delà de 100 millions d’euros, il risque moins d’être fermé.</li>
          <li>Ses dividendes : un fonds « Acc » ou « C » les réinvestit tout seul, un fonds « Dist » ou « D » te les verse.</li>
          <li>Son document d’informations clés, de trois pages : ta plateforme doit te le montrer avant l’achat. Il dit les risques et les frais.</li>
        </ul>
      </details>
      <details open={other}>
        <summary>J’ai choisi un autre fonds</summary>
        {form}
      </details>
      <p className="hint">Triés par frais, puis par nom. MTM ne juge pas leur qualité. Vérifie que ta plateforme propose bien ce fonds avant d’ouvrir ton PEA. Une fois ton choix fait, MTM demande chaque jour son cours à EODHD, avec son seul code.</p>
    </section>
  );
}

export function OpeningDate({ choices }: { choices: Choices }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void saveChoices({ ...choices, openedOn: String(new FormData(e.currentTarget).get("openedOn")) });
      }}
    >
      <Field label="Date de ton premier versement" hint="MTM compte les cinq ans à partir de ce jour.">
        <input name="openedOn" type="date" defaultValue={choices.openedOn ?? undefined} max={new Date().toLocaleDateString("sv-SE")} required />
      </Field>
      <button type="submit">C’est ouvert</button>
    </form>
  );
}

/** `paidOn` : jour de la dernière paie vue, pour proposer le lendemain. */
export function PaymentDay({ choices, paidOn }: { choices: Choices; paidOn: string | null }) {
  const usual = paidOn ? Number(paidOn.slice(8)) + 1 : 5;
  const proposed = usual > LAST_DAY ? 1 : usual;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void saveChoices({ ...choices, day: Number(new FormData(e.currentTarget).get("day")) });
      }}
    >
      <Field label="Jour de chaque mois" hint={`${paidOn && choices.day === null ? "MTM propose le lendemain de ta paie. " : ""}Jusqu’au ${LAST_DAY}, pour qu’il existe tous les mois.`}>
        <select name="day" defaultValue={choices.day ?? proposed}>
          {Array.from({ length: LAST_DAY }, (_, i) => (
            <option key={i} value={i + 1}>
              {i === 0 ? "Le 1er" : `Le ${i + 1}`}
            </option>
          ))}
        </select>
      </Field>
      <button type="submit">Garder ce jour</button>
    </form>
  );
}
