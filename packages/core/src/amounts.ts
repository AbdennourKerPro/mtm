/** Les symboles tels que l'application les affiche : « € », « $US », « AED »… « ETF » ou « ans » n'en sont pas. */
const SYMBOLS = new Set([
  "€",
  "k€",
  "M€",
  "euro",
  "euros",
  "$",
  "£",
  ...Intl.supportedValuesOf("currency").map(
    (currency) => new Intl.NumberFormat("fr-FR", { style: "currency", currency }).formatToParts(1).find((p) => p.type === "currency")!.value,
  ),
]);
// Un nombre, précédé d'un autre s'il s'agit d'une fourchette (« 200 à 300 € »), puis le mot qui suit.
const NUMBER = String.raw`\d(?:[\d\s.,]*\d)?`;
const PATTERN = new RegExp(String.raw`(?:${NUMBER}\s?(?:à|et|ou|-|–)\s?)?[+\-−]?${NUMBER}\s?([^\s\d.,;:!?()«»…]+)`, "g");

/** Où sont les montants dans un texte : positions de début et de fin. */
export function findAmounts(text: string): [number, number][] {
  return [...text.matchAll(PATTERN)].flatMap((m): [number, number][] => (SYMBOLS.has(m[1]!) ? [[m.index, m.index + m[0].length]] : []));
}
