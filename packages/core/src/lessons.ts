/** Une question à choix, corrigée sur l'appareil, sans réseau. */
export interface Question {
  question: string;
  choices: string[];
  /** Position de la bonne réponse. */
  answer: number;
  why: string;
}
export interface Section {
  title: string;
  text: string;
  /** Un petit tableau. La première colonne nomme la ligne. */
  table?: { caption: string; columns: string[]; rows: string[][] };
  /** Des années passées, en % : un tableau qui se lit aussi comme un graphique. */
  years?: { caption: string; columns: string[]; rows: { label: string; values: (number | null)[] }[] };
}
/** Une leçon : du texte brut, un paragraphe par ligne. */
export interface Lesson {
  intro: string;
  sections: Section[];
  /** Un exemple chiffré, inventé. */
  example: string;
  /** Ce qu'il faut retenir, en une phrase. */
  remember: string;
  questions: Question[];
  /** Pages réellement lues, avec le jour de lecture. */
  sources: { url: string; readOn: string }[];
}

/** Part de bonnes réponses, de 0 à 1. */
export const quizScore = (questions: Question[], picked: (number | null)[]) => questions.filter((q, i) => picked[i] === q.answer).length / questions.length;
