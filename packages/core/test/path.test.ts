import { describe, expect, it } from "vitest";
import {
  buildPlan, type Choices, describePath, type FlowView, gestureOf, type GestureId, gestureText, nextGestures, PATH, pathChoices, pathOf, placeOf, type Profile, type Reserves, RULES, screenName, type StepId,
} from "../src/index.ts";

const profile: Profile = { income: 2400, expenses: 1800, steady: true, costlyDebt: false, horizon: "long", reaction: "attendre", taxIncome: 40_000, taxParts: 1 };
const none: Reserves = { savings: 0, hasLep: false, hasPea: false, invested: 0 };
const full: Reserves = { ...none, savings: 6000 };
const open: Reserves = { ...full, hasPea: true };
const euros = (v: number) => `${v} €`;

const at = (p: Partial<Profile> = {}, r: Reserves = none, c: Partial<Choices> = {}, flows: FlowView | null = null) => {
  const plan = buildPlan({ ...profile, ...p }, r);
  const choices = pathChoices(c);
  return { path: pathOf(plan, choices, r, flows), context: { plan, reserves: r, rules: RULES, choices } };
};
const now = (...args: Parameters<typeof at>) => at(...args).path.current?.gesture;
const flows = (saved: number[]): FlowView => {
  const months = saved.map((v, i) => ({ month: `2026-0${i + 1}`, in: 2400, out: 1800, saved: v }));
  return { readOn: "2026-06-01", since: "2026-01-01", months, complete: months.map((m) => m.month), regulars: [], pay: null, observed: null, fees: {}, moves: [] };
};

describe("parcours à long terme", () => {
  it("montre un seul geste, dans l'ordre du plan", () => {
    const debt = { costlyDebt: true };
    expect(now(debt)).toBe("liste");
    expect(now(debt, none, { done: ["liste"] })).toBe("rembourser");
    const unknown = { taxIncome: undefined };
    expect(now(unknown)).toBe("droit");
    const modest = { taxIncome: 20_000 };
    expect(now(modest)).toBe("demander");
    expect(now(modest, none, { done: ["demander"] })).toBe("lep");
    expect(now(modest, { ...none, hasLep: true })).toBe("ranger");
    expect(now({}, none, { done: ["ranger"] })).toBe("virement");
    expect(now({}, none, { done: ["ranger", "virement"] })).toBe("objectif");
    expect(now({}, full)).toBe("facon");
    expect(now({}, full, { way: "libre" })).toBe("plateforme");
    expect(now({}, full, { way: "libre", platform: "fortuneo" })).toBe("pieces");
    expect(now({}, full, { way: "libre", platform: "fortuneo", done: ["pieces"] })).toBe("ouvrir");
    expect(now({}, full, { way: "libre", platform: "fortuneo", openedOn: "2026-12-01" })).toBe("pea");
    expect(now({}, open)).toBe("fonds");
    expect(now({}, open, { fund: "FR001400U5Q4" })).toBe("versement");
    expect(now({}, open, { fund: "FR001400U5Q4", day: 5 })).toBe("achat");
  });

  it("ne s'arrête jamais de proposer les versements, sauf si le plan n'a pas d'actions", () => {
    const invested = { ...open, invested: 500 };
    expect(now({}, invested, { fund: "FR001400U5Q4", day: 5 })).toBe("cap");
    // Tout est franchi, mais le jour n'a jamais été fixé.
    expect(now({}, invested, { fund: "FR001400U5Q4" })).toBe("versement");
    expect(at({ horizon: "court" }, full).path).toMatchObject({ current: null, ahead: [] });
    expect(at({ horizon: "court" }, none).path.steps.map((s) => s.id)).toEqual(["reserve"]);
  });

  it("constate ce qu'il peut, sans attendre une case", () => {
    const transfer = (f: FlowView | null) => at({}, none, {}, f).path.steps[0]!.gestures.find((g) => g.id === "virement");
    expect(transfer(flows([0, 200, 150]))).toMatchObject({ done: true, seen: true });
    expect(transfer(flows([200, 0]))).toMatchObject({ done: false });
    expect(transfer(flows([200]))).toMatchObject({ done: false });
    expect(transfer(null)).toMatchObject({ done: false });
  });

  it("tient une étape franchie pour faite, mais garde ses choix à fixer", () => {
    const { path } = at({}, open);
    const states = Object.fromEntries(path.steps.flatMap((s) => s.gestures.map((g) => [g.id, g.done])));
    expect(states).toMatchObject({ ranger: true, virement: true, objectif: true, facon: false, plateforme: false, pieces: true, ouvrir: true, pea: true });
  });

  it("propose de préparer les choix pendant que la réserve se remplit", () => {
    const waiting = { done: ["ranger", "virement"] } as Partial<Choices>;
    expect(at({}, none, waiting).path.ahead).toEqual(["facon", "plateforme", "fonds"]);
    expect(at({}, none, { ...waiting, way: "libre" }).path.ahead).toEqual(["plateforme", "fonds"]);
    expect(at({}, none).path.ahead).toEqual([]);
    expect(nextGestures(at({}, none, waiting).path)).toEqual(["objectif", "facon", "plateforme", "fonds"]);
    expect(nextGestures(at({}, full).path)).toEqual(PATH.pea);
  });

  it("situe chaque geste et lui donne un texte, quels que soient les chiffres", () => {
    expect(placeOf(at({}, full).path, "plateforme")).toBe("Étape 2 sur 3, geste 2 sur 5");
    const cases = [at(), at({ expenses: 3000 }), at({ expenses: 2400 }), at({}, open, { way: "deleguee", day: 1 })];
    for (const { context } of cases)
      for (const id of Object.values(PATH).flat()) {
        const { title, text } = gestureText(id, context, euros);
        expect(title.length, id).toBeLessThan(60);
        expect(text.length, id).toBeGreaterThan(40);
        expect(title + text, id).not.toMatch(/undefined|null|NaN|\b0 €/);
      }
    expect(gestureText("virement", at().context, euros).title).toMatch(/^Programme 600 € par mois vers ton /);
    expect(gestureText("cap", at({}, open, { day: 1 }).context, euros).text).toContain("Verse 420 € le 1er,");
  });

  it("écarte un réglage illisible sans perdre le reste", () => {
    expect(pathChoices(undefined)).toEqual({ done: [], way: null, platform: null, newBank: null, auto: null, fund: null, day: null, openedOn: null, statementOn: null, fall: null });
    expect(pathChoices({ done: ["ranger", "cap", 3], way: "toString", platform: "fortuneo", fund: "  ", day: 31, openedOn: "hier" })).toEqual({ done: ["ranger"], way: null, platform: "fortuneo", newBank: null, auto: null, fund: null, day: null, openedOn: null, statementOn: null, fall: null });
  });

  it("décrit le parcours sans nommer la plateforme ni le fonds", () => {
    const { path, context } = at({}, full, { way: "libre", platform: "fortuneo", fund: "FR001400U5Q4" });
    const text = describePath(path, context, euros).join("\n");
    expect(text).toContain("Étape 2 sur 3, geste 3 sur 5, celui que MTM montre maintenant : « Prépare tes papiers » [[/long-terme/geste/pieces]]");
    expect(text).toContain("Plateforme : choisie, nom non transmis");
    for (const name of ["Fortuneo", "fortuneo", "FR001400U5Q4"]) expect(text).not.toContain(name);
  });

  it("donne une adresse à chaque geste, et à aucun autre mot", () => {
    expect(gestureOf("/long-terme/geste/plateforme")).toBe("plateforme");
    expect(screenName("/long-terme/geste/plateforme")).toBe("Long terme, geste « Plateforme »");
    for (const path of ["/long-terme/geste/constructor", "/long-terme/geste/", "/long-terme"]) expect(gestureOf(path)).toBeNull();
    const all: GestureId[] = (Object.keys(PATH) as StepId[]).flatMap((s) => [...PATH[s]]);
    expect(new Set(all).size).toBe(all.length);
  });
});
