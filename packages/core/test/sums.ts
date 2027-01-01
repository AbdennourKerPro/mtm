import { expect } from "vitest";

/** Recalcule chaque côté d'un signe égal, y compris dans une égalité à trois termes. Rend le nombre d'égalités. */
export function checkSums(example: string) {
  const plain = example.replace(/[\u00a0\u202f]/g, " ").replace(/(\d) (?=\d{3}(?!\d))/g, "$1").replaceAll(",", ".").replace(/ ?€/g, "");
  const term = "-?\\d[\\d.]*(?<!\\.)(?: %)?";
  const sum = `${term}(?: [×÷+-] ${term})*`;
  const value = (e: string) => Function(`return ${e.replace(/ %/g, "/100").replaceAll("×", "*").replaceAll("÷", "/")}`)() as number;
  const equals = [...plain.matchAll(/ = /g)];
  for (const { index } of equals) {
    const left = plain.slice(0, index).match(new RegExp(`${sum}$`))?.[0];
    const right = plain.slice(index + 3).match(new RegExp(`^${sum}`))?.[0];
    const near = plain.slice(Math.max(0, index - 20), index + 20);
    expect([near, left && right && Math.abs(value(left) - value(right)) < 0.006]).toEqual([near, true]);
  }
  return equals.length;
}
