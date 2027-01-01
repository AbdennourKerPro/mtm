import { describe, expect, it } from "vitest";
import { COURSE_PARTS, courseOfPath, coursePath, COURSES, type CourseId, courseText, describeSite, type Fact, GESTURE_COURSES, isCourse, nextCourse, RULES, screenName } from "../src/index.ts";
import { LOST, PAST } from "../src/basics.ts";
import { checkSums } from "./sums.ts";

const ids = Object.keys(COURSES) as CourseId[];
const all = ids.map((id) => ({ id, ...courseText(id, [], RULES) }));
const words = (s: string) => s.split(/\s+/).length;
const plain = (v: unknown) => JSON.stringify(v).replace(/[\u00a0\u202f]/g, " ");
const fact = (id: Fact["id"], value: number): Fact => ({ id, value, source: `https://www.service-public.gouv.fr/${id}`, readOn: "2027-03-01" });
/** Cumul d'une suite de rendements en %. */
const grow = (rates: number[]) => rates.reduce((v, r) => v * (1 + r / 100), 1);
const monthly = (rate: number, years: number) => {
  let v = 0;
  for (let i = 0; i < years * 12; i++) v = (v + 100) * (1 + rate / 100) ** (1 / 12);
  return v;
};

describe("cours libres", () => {
  it("range chaque cours dans une seule partie, et enchaîne jusqu'au dernier", () => {
    expect(COURSE_PARTS.flatMap((p) => p.courses)).toEqual(ids);
    expect(ids.map(nextCourse)).toEqual([...ids.slice(1), null]);
    expect(Object.values(GESTURE_COURSES).every(isCourse)).toBe(true);
  });
  it("donne à chaque cours une adresse, et refuse les autres", () => {
    for (const id of ids) {
      expect(courseOfPath(coursePath(id))).toBe(id);
      expect(screenName(coursePath(id))).toBe(`Cours : ${COURSES[id]}`);
    }
    for (const path of ["/cours", "/cours/", "/cours/autre", "/cours/constructor", "/long-terme/cours/1"]) expect(courseOfPath(path)).toBeNull();
  });
  it("est complet, court et sourcé", () => {
    for (const l of all) {
      expect(l.sections.length, l.id).toBeGreaterThanOrEqual(3);
      expect(l.questions, l.id).toHaveLength(3);
      expect(l.sources.length, l.id).toBeGreaterThan(0);
      expect(new Set(l.sources.map((s) => s.url)).size, l.id).toBe(l.sources.length);
      for (const s of l.sections) {
        expect(words(s.text), `${l.id} ${s.title}`).toBeLessThan(150);
        for (const row of s.table?.rows ?? []) expect(row, `${l.id} ${s.title}`).toHaveLength(s.table!.columns.length);
        for (const row of s.years?.rows ?? []) expect(row.values, `${l.id} ${s.title}`).toHaveLength(s.years!.columns.length);
      }
      expect(plain(l), l.id).not.toMatch(/undefined|NaN|'/);
    }
  });
  it("ne laisse pas deviner la bonne réponse", () => {
    for (const l of all) expect(new Set(l.questions.map((x) => x.answer)).size, l.id).toBe(3);
    const asked = all.flatMap((l) => l.questions);
    for (const x of asked) expect(new Set(x.choices).size).toBe(3);
    const longest = asked.filter((x) => x.choices.every((c, i) => i === x.answer || c.length < x.choices[x.answer]!.length));
    expect(longest.length).toBeLessThanOrEqual(asked.length / 2);
  });
  it("a des calculs justes dans chaque exemple", () => {
    expect(all.reduce((sum, l) => sum + checkSums(l.example), 0)).toBeGreaterThanOrEqual(20);
  });
  it("cite des moyennes et des cumuls qui suivent les années affichées", () => {
    const [world, book, prices] = [0, 1, 2].map((i) => Object.values(PAST).map((v) => v[i]!)) as [number[], number[], number[]];
    const lost = Object.values(LOST);
    const yearly = (rates: number[]) => (grow(rates) ** (1 / rates.length) - 1) * 100;
    expect(yearly(world)).toBeCloseTo(12.7, 1);
    expect(yearly(book)).toBeCloseTo(1.4, 1);
    expect(yearly(prices)).toBeCloseTo(1.6, 1);
    expect(yearly([...lost, ...world])).toBeCloseTo(5.7, 1);
    expect(grow(lost)).toBeCloseTo(0.8, 2);
    expect(Math.round(grow(world) * 100)).toBe(532);
    expect(Math.round(grow(book) * 100)).toBe(121);
    expect(Math.round(grow(prices) * 100)).toBe(125);
    expect([4, 7].flatMap((r) => [10, 20, 30].map((y) => Math.round(monthly(r, y) / 100)))).toEqual([147, 365, 688, 172, 510, 1176]);
    const fees = all.find((l) => l.id === "frais")!.sections.flatMap((s) => s.table?.rows ?? []);
    for (const [fee, end] of fees.map((r) => r.map((c) => Number(c.replace(/[^\d,]/g, "").replace(",", "."))))) expect(Math.round(100 * (1 + (6 - fee!) / 100) ** 20) * 100).toBe(end);
  });
  it("suit les taux et les impôts du moment", () => {
    const text = plain(courseText("enveloppes", [fact("pfu", 33), fact("prelevementsSociaux", 20)], { ...RULES, livretA: { ...RULES.livretA, ceiling: 30_000 } }));
    expect(text).toContain("jusqu’à 30 000 € pour le Livret A");
    expect(text).toContain("2 000 × 20 % = 400 €");
    expect(text).toContain("2 000 × 33 % = 660 €");
    expect(text).not.toMatch(/31,4|18,6/);
  });
  it("donne les cours à l'assistant, tableaux compris, sans les réponses", () => {
    const site = describeSite([], null).replace(/[\u00a0\u202f]/g, " ");
    for (const id of ids) expect(site).toContain(`Cours « ${COURSES[id]} » [[${coursePath(id)}]]`);
    expect(site).toContain("- 2022 : -12,78 ; 1,38 ; 5,2");
    expect(site).toContain("- 10 ans ; 12 000 € ; 14 700 € ; 17 200 €");
    expect(site).not.toContain(all[0]!.questions[0]!.why.replace(/[\u00a0\u202f]/g, " "));
  });
});
