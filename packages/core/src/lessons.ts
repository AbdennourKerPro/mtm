/** Une leçon rédigée à l'avance par Claude. Texte brut, corrigé sur l'appareil, sans réseau. */
export interface Question {
  question: string;
  choices: string[];
  /** Position de la bonne réponse. */
  answer: number;
  why: string;
}
export interface Lesson {
  intro: string;
  sections: { title: string; text: string }[];
  /** Un exemple chiffré, inventé. */
  example: string;
  /** Ce qu'il faut retenir, en une phrase. */
  remember: string;
  questions: Question[];
  /** Pages réellement lues, vérifiées. */
  sources: string[];
}
/** Les huit leçons, dans l'ordre de `LESSONS`. */
export interface Course {
  lessons: Lesson[];
  readOn: string;
}

/** Part de bonnes réponses, de 0 à 1. */
export const quizScore = (questions: Question[], picked: (number | null)[]) => questions.filter((q, i) => picked[i] === q.answer).length / questions.length;
