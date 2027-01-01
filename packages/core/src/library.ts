import { baisses, enveloppes, essentiel, fonds, frais, live, type Live, placements, rendements, temps } from "./basics.ts";
import { polish } from "./course.ts";
import type { CourseId } from "./courses.ts";
import type { Lesson } from "./lessons.ts";
import type { Fact, Rules } from "./rules.ts";
import { gains, levier, plateformes, styles } from "./trading.ts";

const TEXTS: Record<CourseId, (now: Live) => Lesson> = { essentiel, placements, enveloppes, rendements, baisses, temps, frais, fonds, styles, gains, levier, plateformes };

/** Le texte d'un cours libre, avec les taux, plafonds et impôts du moment. */
export const courseText = (id: CourseId, facts: Fact[], rules: Rules): Lesson => polish(TEXTS[id](live(facts, rules)));
