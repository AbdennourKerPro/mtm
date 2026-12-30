import { type Choices, type Comparison, FUND_LIMIT, fundRows, gesturePath, isIsin, LAST_DAY, PLATFORM_NAMES, platformRows, type Way, WAYS } from "@mtm/core";
import { Decimal } from "decimal.js";
import { type ReactNode, useState } from "react";
import { Source } from "./Advice.tsx";
import { Field } from "./Form.tsx";
import { money, percent } from "./format.ts";
import { Term } from "./Lexicon.tsx";
import { follow } from "./router.ts";
import { saveChoices } from "./store.ts";

/** Une proposition, ses faits, et un bouton. Aucune n'est mise en avant : seul le choix déjà fait est marqué. */
function Option({ title, chosen, choose, label, children }: { title: string; chosen: boolean; choose?: () => void; label: string; children: ReactNode }) {
  return (
    <li className={chosen ? "chosen" : undefined}>
      {chosen && <span className="rank">Ton choix</span>}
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

export function WayChoice({ choices }: { choices: Choices }) {
  return (
    <section className="ranked">
      <h2>Trois façons de faire</h2>
      <ul>
        {(Object.keys(WAYS) as Way[]).map((id) => {
          const w = WAYS[id];
          return (
            <Option
              key={id}
              title={w.name}
              chosen={choices.way === id}
              label="Choisir cette façon"
              // Le fonds noté pour une façon n'a plus de sens pour une autre.
              choose={() => void saveChoices({ ...choices, way: id, fund: null })}
            >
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
      <p className="hint">Les frais se paient chaque année, même quand la Bourse baisse. Aucune de ces façons ne garantit un gain.</p>
    </section>
  );
}

export function PlatformChoice({ choices, comparison, opened }: { choices: Choices; comparison: Comparison | null; opened: boolean }) {
  return (
    <section className="ranked">
      <h2>Comparer les plateformes</h2>
      <p>
        Coût de douze achats de 500 €, un par mois, dans un <Term word="PEA" />. Les frais internes du fonds s’ajoutent partout.
      </p>
      {opened && <p className="hint">Ton PEA est déjà ouvert : en changer passe par un transfert, dont la loi plafonne les frais à 150 €.</p>}
      {(choices.way === "maison" || choices.way === "deleguee") && <p className="hint">Avant de choisir, vérifie que la plateforme propose bien « {WAYS[choices.way].name} » dans son PEA.</p>}
      <ul>
        {platformRows(comparison).map((p) => (
          <Option
            key={p.id}
            title={PLATFORM_NAMES[p.id]}
            chosen={choices.platform === p.id}
            label={`Choisir ${PLATFORM_NAMES[p.id]}`}
            choose={p.monthly === null ? undefined : () => void saveChoices({ ...choices, platform: p.id })}
          >
            <p className="cost">{p.monthly === null ? "Pas de PEA" : `${money(new Decimal(p.monthly).times(12))} de frais sur un an`}</p>
            <p>{p.how}</p>
            <Source url={p.source} readOn={p.readOn} />
          </Option>
        ))}
      </ul>
      <p className="hint">
        Triées par frais, ce qui ne dit rien de la qualité du service. Regarde aussi les fonds proposés, l’achat programmé et le service client, et relis la grille tarifaire
        officielle avant d’ouvrir un compte.
      </p>
    </section>
  );
}

export function FundChoice({ choices, comparison }: { choices: Choices; comparison: Comparison | null }) {
  const [error, setError] = useState("");
  const free = choices.way !== "maison" && choices.way !== "deleguee";
  const funds = fundRows(comparison);
  const other = choices.fund !== null && !funds.some((f) => f.isin === choices.fund);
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
      <ul>
        {funds.map((f) => (
          <Option key={f.isin} title={f.name} chosen={choices.fund === f.isin} label="Choisir ce fonds" choose={() => void saveChoices({ ...choices, fund: f.isin })}>
            <p className="cost">{percent(f.fee)} de frais par an</p>
            <p>
              {f.isin}, indice {f.index}
              {f.size !== null && `, ${f.size.toLocaleString("fr-FR")} millions d’euros`}.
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
          <li>Il réinvestit les dividendes, mention « Acc » ou « C », si tu n’as pas besoin de revenus.</li>
        </ul>
      </details>
      <details open={other}>
        <summary>J’ai choisi un autre fonds</summary>
        {form}
      </details>
      <p className="hint">Triés par frais, puis par nom. MTM ne juge pas leur qualité.</p>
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

export function PaymentDay({ choices }: { choices: Choices }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void saveChoices({ ...choices, day: Number(new FormData(e.currentTarget).get("day")) });
      }}
    >
      <Field label="Jour de chaque mois" hint={`Jusqu’au ${LAST_DAY}, pour qu’il existe tous les mois.`}>
        <select name="day" defaultValue={choices.day ?? 5}>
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
