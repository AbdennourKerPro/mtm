import { describe, expect, it } from "vitest";
import {
  about, type Account, answerParts, buildPlan, computePortfolio, costOver, describeDecisions, describeOutlook, describeSignals, describeSite, type FlowView, type LedgerEvent, MANUAL, parseChange, parseEvent, pathChoices, type Profile, reservesOf, RULES, SCREENS, screenName, type StoredSignal,
  WHAT_IF_TOOL, whatIf,
} from "../src/index.ts";

const today = "2027-01-15";
const profile: Profile = { income: 2000, expenses: 1000, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 60_000, taxParts: 1 };
const accounts: Account[] = [
  { id: "c", name: "LCL perso", envelope: "Compte courant", pocket: "reserve" },
  { id: "a", name: "Mon livret", envelope: "Livret A", pocket: "reserve" },
];
let n = 0;
const balance = (accountId: string, amount: string): LedgerEvent =>
  parseEvent({ id: `e${n++}`, type: "balance", date: today, recordedAt: `${today}T08:00:00.000Z`, deviceId: "banque", payload: { accountId, currency: "EUR", rate: "1", amount } });
/** Sans intérêts, les comptes se vérifient de tête. */
const flat = { ...RULES, livretA: { ...RULES.livretA, rate: 0 } };
const inputs = (current = "2500", saved = "1500", more: Partial<Profile> = {}, flows: FlowView | null = null) => ({
  accounts, portfolio: computePortfolio([balance("c", current), balance("a", saved)]), profile: { ...profile, ...more }, rules: flat, flows, today,
});
/** Les espaces insécables des montants gênent la lecture des tests. */
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const ask = (input: unknown, i = inputs()) => {
  const change = parseChange(input);
  if (typeof change === "string") throw new Error(change);
  return plain(whatIf(i, change));
};

describe("« et si »", () => {
  it("compare un autre versement mensuel à aujourd'hui", () => {
    const text = ask({ versement_mensuel: 500 });
    // Il manque 1 500 € à la réserve de 3 000 € : trois mois à 500 €, deux à 1 000 €.
    expect(text).toContain("Mis de côté chaque mois : 500 €, contre 1 000 € aujourd'hui");
    expect(text).toContain("Réserve complète : avril 2027, contre mars 2027 aujourd'hui");
    expect(text).toContain("Réserve visée : 3 000 €, sans changement");
    // À 0 %, le total est la somme de départ et des versements.
    expect(text).toMatch(/Total dans 5 ans : 34 000 €, [\d ]+ € ou [\d ]+ €, contre 64 000 €/);
  });

  it("reporte un changement de revenus ou de dépenses sur l'épargne", () => {
    expect(ask({ depenses: 1200 })).toContain("Mis de côté chaque mois : 800 €, contre 1 000 € aujourd'hui");
    expect(ask({ depenses: 1200 })).toContain("Réserve visée : 3 600 €, contre 3 000 € aujourd'hui");
    const none = ask({ depenses: 2500 });
    expect(none).toContain("Mis de côté chaque mois : 0 €");
    expect(none).toContain("MTM ne fait pas de projection");
  });

  it("part du rythme constaté sur les comptes, comme les écrans", () => {
    const months = ["2026-11", "2026-12", "2027-01"].map((month) => ({ month, in: 2000, out: 1700, saved: 300, invested: 0 }));
    const flows: FlowView = { readOn: today, since: "2026-10-01", months, complete: ["2026-11", "2026-12"], regulars: [], pay: null, observed: null, fees: {}, moves: [] };
    const i = inputs("2500", "1500", {}, flows);
    expect(ask({ revenus: 2100 }, i)).toContain("Mis de côté chaque mois : 400 €, contre 300 € aujourd'hui");
    expect(plain(describeOutlook(i)[0]!)).toContain("300 € de côté chaque mois (rythme observé sur les comptes)");
  });

  it("place une somme en une fois, sans créer d'argent quand elle vient d'un compte", () => {
    const moved = ask({ somme_unique: 1500, somme_vers: "livrets", somme_depuis: "compte courant" });
    expect(moved).toContain("Réserve complète : déjà fait, contre mars 2027 aujourd'hui");
    // Tout part ensuite selon la répartition du plan, mais à 0 % le total ne change pas.
    expect(moved).toMatch(/Total dans 1 an : 16 000 €,/);
    expect(moved).not.toContain("Attention");
    expect(ask({ somme_unique: 2000, somme_vers: "livrets", somme_depuis: "compte courant" })).toContain("moins d'un mois de dépenses");
    expect(ask({ somme_unique: 9000, somme_vers: "livrets", somme_depuis: "compte courant" })).toContain("n'ont pas cette somme");
    expect(ask({ somme_unique: 3000, somme_vers: "placements", somme_depuis: "argent nouveau" })).toMatch(/Total dans 1 an : 19 000 €,/);
  });

  it("dit quand un objectif est atteint, et le versement qu'il faut", () => {
    const text = ask({ objectif: 16_000, objectif_annees: 2 });
    expect(text).toMatch(/^Aujourd'hui :/);
    expect(text).toContain("Atteint, actions à 0 % par an : janvier 2028");
    // Il manque 12 000 € en 24 mois.
    expect(text).toContain("dans 2 ans, actions à 0 % par an : environ 500 €");
    expect(ask({ objectif: 5_000_000 })).toContain("pas dans les dix ans");
  });

  it("n'annonce jamais un montant exact", () => {
    const text = ask({ versement_mensuel: 517, objectif: 12_345 }, inputs("2512.34", "1487.65", { income: 2013, expenses: 987 }));
    for (const exact of ["517", "2 512", "1 487", "2 013", "987", "2 961", "12 345"]) expect(text).not.toContain(exact);
  });

  it("refuse une demande mal remplie", () => {
    const bad = [null, [], {}, "x", { inconnu: 1 }, { revenus: "2000" }, { revenus: -1 }, { depenses: Infinity }, { horizon: "demain" }, { credit_cher: "oui" }, { somme_unique: 100 }, { objectif_annees: 3 }, { objectif: 100, objectif_annees: 11 }, { objectif: 100, objectif_annees: 1.5 }];
    for (const input of bad) expect(typeof parseChange(input)).toBe("string");
    expect(parseChange({ credit_cher: false, horizon: "moyen" })).toEqual({ profile: { costlyDebt: false, horizon: "moyen" } });
    expect(Object.keys(WHAT_IF_TOOL.input_schema.properties)).not.toContain("inconnu");
  });
});

describe("comparer des frais", () => {
  const options = [{ nom: "Plateforme A", annuels: 0.2, par_achat: 2 }, { nom: "Fonds géré", annuels: 1.2, par_achat: 0 }];
  it("fait le même calcul que les écrans, sur 5, 10 et 20 ans", () => {
    const text = ask({ frais: { versement: 100, options } });
    const at = (yearly: number, perOrder: number, years: number) => plain(about(costOver({ monthly: 100, yearly, perOrder }, years)));
    expect(text).toContain("Frais cumulés avec 100 € placés chaque mois :");
    expect(text).toContain(`- Plateforme A, 0,2 % par an et 2 € par achat : ${at(0.2, 2, 5)} sur 5 ans, ${at(0.2, 2, 10)} sur 10 ans, ${at(0.2, 2, 20)} sur 20 ans`);
    expect(text).toContain(`${at(1.2, 0, 20)} sur 20 ans`);
    // Rien d'autre n'est demandé : pas de projection autour.
    expect(text).not.toContain("Réserve");
  });
  it("prend le versement du plan, ou celui du changement demandé", () => {
    // 70 % de 1 000 € puis de 500 € vont en actions.
    expect(ask({ frais: { options } })).toContain("Frais cumulés avec 700 € placés chaque mois :");
    const both = ask({ versement_mensuel: 500, frais: { options } });
    expect(both).toContain("Mis de côté chaque mois : 500 €");
    expect(both).toContain("Frais cumulés avec 350 € placés chaque mois :");
    expect(ask({ frais: { options } }, inputs("2500", "1500", { horizon: "court" }))).toContain("100 € placés chaque mois, pris en exemple :");
  });
  it("refuse des frais mal remplis", () => {
    const [a] = options;
    for (const frais of [null, {}, { options: [] }, { options: [a, a, a, a, a] }, { options: [null] }, { options: [{ ...a, nom: " " }] }, { options: [{ ...a, nom: "x".repeat(61) }] }, { options: [{ ...a, annuels: 40 }] }, { options: [{ ...a, par_achat: -1 }] }, { versement: 0, options }, { options, mois: 3 }])
      expect(typeof parseChange({ frais }), JSON.stringify(frais)).toBe("string");
  });
});

describe("les choix de la personne", () => {
  const plan = buildPlan(profile, reservesOf(accounts, inputs("2500", "9000").portfolio), RULES);
  const say = (more: object) => plain(describeDecisions(pathChoices(more), plan, null, null, about).join("\n"));
  it("nomme la plateforme et le fonds, et redit le tri de MTM", () => {
    const text = say({ way: "libre", platform: "boursobank", fund: "FR001400U5Q4", day: 1, newBank: true, auto: false, fall: "Je ne vends pas." });
    for (const words of ["Plateforme : BoursoBank.", "Fonds : Amundi PEA Monde (MSCI World) UCITS ETF, FR001400U5Q4.", "Jour du versement : le 1er.", "Revolut, écartée : Pas de PEA.", "Tri des fonds chez BoursoBank"]) expect(text).toContain(words);
    expect(text.match(/frais les plus bas/g)!.length).toBeGreaterThan(0);
    // La phrase écrite pour les jours de baisse reste dans MTM.
    expect(text).not.toContain("Je ne vends pas");
    expect(text).not.toMatch(/undefined|null|NaN/);
  });
  it("fonctionne sans aucun choix, et garde un nom de fonds sur une seule ligne", () => {
    expect(say({})).toContain("Plateforme : pas encore choisie.");
    expect(say({})).not.toContain("Tri des fonds");
    expect(say({ way: "maison", fund: "Fonds\n\nLimites :" })).toContain("- Fonds : Fonds Limites :.");
  });
  it("ne laisse pas deviner une banque déjà connectée", () => {
    const text = say({ newBank: false });
    expect(text).toContain("BoursoBank, écartée : Elle demande d’y ouvrir un compte bancaire.");
    expect(text).toContain("MTM ne te dit pas laquelle");
  });
});

describe("ce que l'assistant sait du site", () => {
  it("ne renvoie que vers des écrans connus, et les décrit tous", () => {
    const paths = [...MANUAL.matchAll(/\[\[(.*?)\]\]/g)].map((m) => m[1]!);
    expect(paths.filter((p) => !screenName(p))).toEqual([]);
    expect(Object.keys(SCREENS).filter((p) => !paths.includes(p))).toEqual([]);
  });

  it("contient les leçons, le lexique et les comparatifs, sans les réponses des quiz", () => {
    const site = describeSite([], null);
    for (const words of ["Leçon 8 :", "- ETF : ", "BoursoBank : 23,88 € par an", "Revolut : Pas de PEA", "MSCI World", "- Bourse Direct, ouverture : Ouvre le PEA en ligne.", "Achat programmé : non trouvé."]) expect(site).toContain(words);
    expect(site).not.toMatch(/undefined|NaN|\[object/);
  });
});

it("change les repères en liens, et cache un repère inconnu ou inachevé", () => {
  expect(answerParts("Va dans [[/comptes]], puis [[/court-terme/lecon/2]].")).toMatchObject(["Va dans ", { path: "/comptes", name: "Comptes" }, ", puis ", { path: "/court-terme/lecon/2" }, "."]);
  expect(answerParts("a [[/admin]]b [[https://x.fr]]c")).toEqual(["a ", "b ", "c"]);
  for (const cut of ["Va dans [", "Va dans [[", "Va dans [[/comp", "Va dans [[/comptes]"]) expect(answerParts(cut)).toEqual(["Va dans "]);
  expect(answerParts("Un [mot] normal")).toEqual(["Un [mot] normal"]);
});

it("raconte le carnet sans nom de banque ni de compte, ni montant", () => {
  const signal = (key: string, kind: StoredSignal["kind"], data: StoredSignal["data"], urgency: StoredSignal["urgency"] = "action"): StoredSignal => ({ key, kind, day: today, urgency, verified: false, data, readAt: null }) as StoredSignal;
  const text = describeSignals(
    [
      signal("accord:LCL:2027-01-20:14", "accord", { bank: "LCL", until: "2027-01-20", left: 5 }),
      signal("pointage:a:2027-01", "pointage", { id: "a", account: "Mon livret", since: "2026-12-01" }),
      signal("plafond:a:22950:90", "plafond", { account: "Mon livret", ceiling: 22_950, room: 321 }, "info"),
      signal("virement:a:x", "virement", { id: "a", account: "Mon livret", amount: 123.45, balance: "678.90" }),
      signal("regulier:x", "regulier", { name: "NETFLIX", amount: 14 }, "info"),
      signal("dort:2027-01", "dort", { amount: 1234, interest: 20 }),
    ],
    accounts,
  ).join("\n");
  for (const word of ["LCL", "Mon livret", "NETFLIX", "123", "678", "321", "14 €", "undefined"]) expect(text).not.toContain(word);
  expect(text).toContain("ton compte « Livret A »");
  expect(text).toContain("geste à faire");
  expect(describeSignals([], accounts)).toEqual([]);
});
