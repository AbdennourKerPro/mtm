/** Les cours libres, à lire dans l'ordre qu'on veut. Les huit leçons du court terme restent à part : leurs quiz ouvrent la simulation. */
export const COURSES = {
  essentiel: "L’essentiel en cinq minutes",
  placements: "Où ton argent peut aller",
  enveloppes: "Livret, PEA, assurance-vie : les enveloppes",
  rendements: "Ce que ça rapporte vraiment, année par année",
  baisses: "Les krachs, et combien de temps ils durent",
  temps: "Le temps, l’inflation et les versements réguliers",
  frais: "Les frais, même quand tu perds",
  fonds: "Choisir un fonds et éviter les pièges",
  styles: "Quelques minutes, jours ou mois : les styles de trading",
  gains: "Ce que gagnent vraiment les traders particuliers",
  levier: "Levier, CFD, options, crypto : les produits risqués",
  plateformes: "Où trader, et ce que chaque plateforme permet",
} as const;
export type CourseId = keyof typeof COURSES;
export const COURSE_PARTS: { title: string; text: string; courses: CourseId[] }[] = [
  { title: "Par où commencer", text: "Une vue d’ensemble : placer longtemps, trader, et ce qui les sépare.", courses: ["essentiel"] },
  { title: "Placer à long terme", text: "Les bases pour faire grandir ton épargne sur des années, avec les chiffres des années passées.", courses: ["placements", "enveloppes", "rendements", "baisses", "temps", "frais", "fonds"] },
  { title: "Trader à court terme", text: "Les façons de faire, ce qu’elles rapportent et où elles sont possibles.", courses: ["styles", "gains", "levier", "plateformes"] },
];
export const isCourse = (v: unknown): v is CourseId => typeof v === "string" && Object.hasOwn(COURSES, v);
export const coursePath = (id: CourseId) => `/cours/${id}`;
export const courseOfPath = (path: string): CourseId | null => {
  const id = path.match(/^\/cours\/([a-z]+)$/)?.[1];
  return isCourse(id) ? id : null;
};
/** Le cours suivant, dans l'ordre des parties. Null après le dernier. */
export const nextCourse = (id: CourseId): CourseId | null => {
  const all = COURSE_PARTS.flatMap((p) => p.courses);
  return all[all.indexOf(id) + 1] ?? null;
};
