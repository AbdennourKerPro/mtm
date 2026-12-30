import { useState } from "react";
import { Dialog } from "./Form.tsx";

export const LEXICON = {
  Action: "Une part d’une entreprise. Sa valeur monte et descend chaque jour, et peut tomber à zéro si l’entreprise disparaît.",
  ETF: "Un fonds coté en Bourse qui copie un indice, par exemple plus de mille grandes entreprises du monde. Un seul achat te place dans toutes à la fois, pour des frais faibles. Sa valeur suit le marché, à la hausse comme à la baisse.",
  Dividende: "La part du bénéfice qu’une entreprise verse à ses actionnaires.",
  "Compte-titres": "Un compte pour acheter toutes sortes de titres, sans plafond ni durée, mais sans avantage fiscal.",
  Courtier: "L’intermédiaire qui passe tes achats et tes ventes en Bourse et garde tes titres. Une banque peut être ton courtier.",
  "Frais de courtage": "Ce que le courtier prend à chaque achat ou vente. Sur de petites sommes, ils pèsent vite lourd.",
  "Assurance-vie":
    "Une enveloppe d’épargne où l’on place dans des fonds, garantis ou non. Elle devient plus avantageuse fiscalement après huit ans. Malgré son nom, l’argent reste disponible.",
  LEP: "Livret d’épargne populaire. Un livret garanti, mieux payé que le Livret A, réservé aux personnes sous un plafond de revenus.",
  "Livret A": "Un livret garanti par l’État, disponible à tout moment, dont les intérêts ne sont pas imposés.",
  "Moins-value": "La perte constatée quand on vend moins cher qu’on n’a acheté. La plus-value est l’inverse.",
  PEA: "Plan d’épargne en actions. Une enveloppe pour investir en Bourse, limitée à 150 000 € de versements et à un plan par personne. Après cinq ans, les gains ne paient plus d’impôt sur le revenu, seulement les prélèvements sociaux. Un retrait avant cinq ans ferme en principe le plan.",
  "Prix de revient": "Ce que tes titres t’ont coûté en moyenne, frais d’achat compris. En dessous de ce prix, tu vends à perte.",
  "Prélèvements sociaux": "Une contribution prélevée sur les gains de placement, en plus de l’impôt sur le revenu.",
  "Revenu fiscal de référence": "Un montant calculé par les impôts, écrit sur ton avis d’imposition à côté du nombre de parts.",
  Trading: "Acheter et vendre souvent pour profiter de petites variations. La plupart des particuliers qui s’y essaient perdent de l’argent.",
} as const;
export type Word = keyof typeof LEXICON;

/** Un mot technique qu'on peut toucher pour lire sa définition. */
export function Term({ word, children }: { word: Word; children?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="term" onClick={() => setOpen(true)}>
        {children ?? word}
      </button>
      {open && (
        <Dialog title={word} onClose={() => setOpen(false)}>
          <p className="definition">{LEXICON[word]}</p>
        </Dialog>
      )}
    </>
  );
}

export function Lexicon() {
  return (
    <details className="lexicon">
      <summary>Les mots à connaître</summary>
      <dl>
        {(Object.keys(LEXICON) as Word[])
          .sort((a, b) => a.localeCompare(b, "fr"))
          .map((w) => (
            <div key={w}>
              <dt>{w}</dt>
              <dd>{LEXICON[w]}</dd>
            </div>
          ))}
      </dl>
    </details>
  );
}
