import { describe, expect, it } from "vitest";
import { guessMapping, guessType, headerIndex, importRows, parseAmount, parseCsv, parseDate } from "../src/index.ts";

const context = { accountId: "pea", deviceId: "d", recordedAt: "2026-12-26T00:00:00.000Z" };
const load = (csv: string) => {
  const [header, ...rows] = parseCsv(csv);
  return importRows(rows, guessMapping(header!), context);
};

describe("lecture d'un relevé", () => {
  it("lit guillemets, séparateurs et lignes vides", () => {
    expect(parseCsv('\uFEFFa;b\r\n"x;1";"dit ""oui"""\r\n\r\n')).toEqual([["a", "b"], ["x;1", 'dit "oui"']]);
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it.each([
    ["1 234,56 €", "1234.56"],
    ["1.234,56", "1234.56"],
    ["1,234.56", "1234.56"],
    ["-12,5", "-12.5"],
    ["0,00000012", "0.00000012"],
    ["abc", null],
    ["", null],
  ])("nombre %s", (raw, expected) => expect(parseAmount(raw)).toBe(expected));

  it("lit les dates françaises et ISO", () => {
    expect(parseDate("05/01/2026")).toBe("2026-01-05");
    expect(parseDate("2026-01-05T10:00:00Z")).toBe("2026-01-05");
    expect(parseDate("31/02/2026")).toBeNull();
  });

  it.each([
    ["ACHAT COMPTANT", "buy"],
    ["Vente", "sell"],
    ["Dividende", "dividend"],
    ["Virement sortant", "withdrawal"],
    ["Virement reçu", "deposit"],
    ["Frais de courtage", "fee"],
    ["Prélèvements sociaux", "tax"],
    ["Mystère", null],
  ])("type %s", (raw, type) => expect(guessType(raw)).toBe(type));

  const csv = `Date;Opération;Code ISIN;Libellé;Quantité;Cours;Montant net;Frais;Devise
03/02/2026;Vente;FR0000120271;TotalEnergies;2;60,10;118,20;2,00;EUR
05/01/2026;Achat;FR0000120271;TotalEnergies;10;55,00;552,00;2,00;EUR
05/01/2026;Versement;;;;;1 000,00;;EUR
04/01/2026;Achat;US0378331005;Apple;1;200;200;0;USD
03/01/2026;Mystère;;;;;5;;EUR`;

  it("associe les colonnes et explique chaque ligne refusée", async () => {
    const result = await load(csv);
    expect(result[1]).toMatchObject({
      event: { type: "buy", date: "2026-01-05", payload: { asset: { id: "FR0000120271" }, quantity: "10", price: "55", fees: "2" } },
    });
    expect(result[2]).toMatchObject({ event: { type: "deposit", payload: { amount: "1000" } } });
    expect(result[3]).toEqual({ line: 5, error: "Taux de change manquant pour USD" });
    expect(result[4]).toMatchObject({ line: 6, error: expect.stringContaining("Mystère") });
  });

  it("rétablit l'ordre du jour quand le relevé va du plus récent au plus ancien", async () => {
    const at = (r: unknown) => (r as { event: { recordedAt: string } }).event.recordedAt;
    const result = await load(csv);
    expect(at(result[2]) < at(result[1])).toBe(true);
  });

  it("donne les mêmes identifiants à un second import, et garde deux lignes identiques", async () => {
    const twice = "Date;Type;Montant\n01/01/2026;Versement;50\n01/01/2026;Versement;50";
    const ids = async () => (await load(twice)).map((r) => ("event" in r ? r.event.id : ""));
    const first = await ids();
    expect(new Set(first).size).toBe(2);
    expect(await ids()).toEqual(first);
  });
});

describe("relevés incomplets ou habillés", () => {
  const read = (text: string) => {
    const all = parseCsv(text);
    const skipped = headerIndex(all);
    const [header, ...rows] = all.slice(skipped);
    return importRows(rows, guessMapping(header!), { ...context, skipped });
  };
  const HEAD = "Date opération;Date valeur;Opération;Valeur;Code ISIN;Montant;Quantité;Cours";

  it("saute les lignes au-dessus des colonnes et garde le bon numéro de ligne", async () => {
    const result = await read(`PEA, compte 000, Exemple, page 1, 2, 3\nÉdité le;30/12/2026\n${HEAD}\n05/01/2026;07/01/2026;ACHAT COMPTANT;MONDE;FR001400U5Q4;-501,99;100;5\n06/01/2026;;INCONNU;;;1;;`);
    expect(result[0]).toMatchObject({ line: 4, event: { type: "buy", payload: { price: "5", quantity: "100", fees: "1.99" } } });
    expect(result[1]).toMatchObject({ line: 5, error: expect.stringContaining("INCONNU") });
  });
  it("déduit les frais du montant net, à l'achat comme à la vente", async () => {
    const [buy, sell, exact] = await read(`${HEAD}\n05/01/2026;;Achat;M;FR001400U5Q4;-50,99;10;5\n05/01/2026;;Vente;M;FR001400U5Q4;49,01;10;5\n05/01/2026;;Achat;M;FR001400U5Q4;-49,98;10;5`);
    expect(buy).toMatchObject({ event: { payload: { fees: "0.99" } } });
    expect(sell).toMatchObject({ event: { payload: { fees: "0.99" } } });
    expect(exact).toMatchObject({ event: { payload: { fees: "0" } } });
  });
  it("déduit un prix absent, frais mis à part", async () => {
    const [row] = await read("Date;Type;ISIN;Quantité;Montant;Frais\n05/01/2026;Achat;FR001400U5Q4;10;52;2");
    expect(row).toMatchObject({ event: { payload: { price: "5", fees: "2" } } });
  });
  it("refuse un montant qui contredit la quantité et le prix", async () => {
    const [row] = await read(`${HEAD}\n05/01/2026;;Achat;M;FR001400U5Q4;-900;10;5`);
    expect(row).toMatchObject({ error: "Montant, quantité et prix ne vont pas ensemble" });
  });
  it("lit le sens d'un virement dans son signe", async () => {
    const result = await read(`${HEAD}\n05/01/2026;;Virement;;;500;;\n06/01/2026;;Virement;;;-200;;`);
    expect(result).toMatchObject([{ event: { type: "deposit", payload: { amount: "500" } } }, { event: { type: "withdrawal", payload: { amount: "200" } } }]);
  });
});
