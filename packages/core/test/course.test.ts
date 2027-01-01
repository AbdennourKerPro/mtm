import { describe, expect, it } from "vitest";
import { ACTIVE, courseOf, type Fact, LESSONS } from "../src/index.ts";
import { checkSums } from "./sums.ts";

const course = courseOf([]);
const fact = (id: Fact["id"], value: number): Fact => ({ id, value, source: `https://www.service-public.gouv.fr/${id}`, readOn: "2027-03-01" });
const words = (s: string) => s.split(/\s+/).length;

describe("leçons", () => {
  it("a une leçon complète par titre", () => {
    expect(course).toHaveLength(LESSONS.length);
    for (const l of course) {
      expect(l.sections.length).toBeGreaterThanOrEqual(3);
      expect(l.questions).toHaveLength(5);
      for (const s of l.sections) expect(words(s.text)).toBeLessThan(150);
      for (const x of l.questions) {
        expect(new Set(x.choices).size).toBe(3);
        expect(x.choices[x.answer]).toBeTruthy();
      }
    }
  });
  it("ne laisse pas deviner la bonne réponse par sa place ou sa longueur", () => {
    const all = course.flatMap((l) => l.questions);
    for (const place of [0, 1, 2]) expect(all.filter((x) => x.answer === place).length).toBeGreaterThanOrEqual(10);
    for (const l of course) expect(new Set(l.questions.map((x) => x.answer)).size).toBe(3);
    const longest = all.filter((x) => x.choices.every((c, i) => i === x.answer || c.length < x.choices[x.answer]!.length));
    expect(longest.length).toBeLessThanOrEqual(all.length / 2);
  });
  it("a des calculs justes dans chaque exemple", () => {
    const checked = course.reduce((sum, { example }) => sum + checkSums(example), 0);
    expect(checked).toBeGreaterThanOrEqual(25);
  });
  it("suit les taux relevés chaque semaine dans la leçon 3 seulement", () => {
    const later = courseOf([fact("pfu", 33), fact("taxeAchat", 0.5)]);
    const text = JSON.stringify(later[2]).replace(/[\u00a0\u202f]/g, " ");
    expect(text).toContain("imposé à 33 %");
    expect(text).toContain("1 + 5 + 1 = 7,00 €");
    expect(text).toContain("18,6 %");
    expect(text).not.toContain("31,4");
    expect(later[2]!.sources).toContainEqual({ url: "https://www.service-public.gouv.fr/pfu", readOn: "2027-03-01" });
    expect(later.toSpliced(2, 1)).toEqual(course.toSpliced(2, 1));
  });
  it("décrit les règles que MTM applique vraiment", () => {
    expect(ACTIVE).toMatchObject({ fee: 1, maxLoss: 0.01, maxWeight: 0.2, orderDays: 30, weeks: 8, closed: 10, compliance: 0.9, drawdown: 0.15, paperCash: 10_000 });
  });
});
