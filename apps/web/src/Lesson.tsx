import { ACTIVE, lessonPassed, LESSONS, quizScore, type Question } from "@mtm/core";
import { useState } from "react";
import { lessonPath } from "./Active.tsx";
import { Source } from "./Advice.tsx";
import { percent } from "./format.ts";
import { follow } from "./router.ts";
import { saveProgress, type Snapshot } from "./store.ts";

export function LessonScreen({ number, store, askAbout }: { number: number; store: Snapshot; askAbout: (question: string) => void }) {
  const [attempt, setAttempt] = useState(0);
  const course = store.advice?.course;
  const lesson = course?.lessons[number - 1];
  if (!course || !lesson) return <Missing store={store} />;
  const title = LESSONS[number - 1]!;
  return (
    <article className="lesson">
      <p className="lead">{lesson.intro}</p>
      {lesson.sections.map((s) => (
        <section key={s.title}>
          <h2>{s.title}</h2>
          {s.text.split(/\n+/).map((p) => (
            <p key={p}>{p}</p>
          ))}
        </section>
      ))}
      <section className="example">
        <h2>Un exemple</h2>
        {lesson.example.split(/\n+/).map((p) => (
          <p key={p}>{p}</p>
        ))}
      </section>
      <p className="remember">
        <strong>À retenir :</strong> {lesson.remember}
      </p>
      <div className="hint">
        Rédigé par Claude. Ce n’est pas le conseil d’un professionnel agréé.
        {lesson.sources.map((url) => (
          <div key={url}>
            <Source url={url} readOn={course.readOn} />
          </div>
        ))}
        <button type="button" className="link" onClick={() => askAbout(`J’ai une question sur la leçon « ${title} » : `)}>
          Poser une question sur cette leçon
        </button>
      </div>
      <Quiz key={attempt} number={number} questions={lesson.questions} store={store} onRetry={() => setAttempt(attempt + 1)} />
    </article>
  );
}

function Missing({ store }: { store: Snapshot }) {
  const job = store.advice?.jobs.find((j) => j.kind === "lecons");
  const text = !store.advice
    ? "Les leçons n’ont pas encore été chargées sur cet appareil. Ouvre MTM une fois avec du réseau."
    : !store.advice.configured
      ? "Il manque la clé de Claude, qui rédige les leçons. Ajoute-la dans Cloudflare, sous le nom ANTHROPIC_API_KEY."
      : job?.state === "échec"
        ? "Claude n’a pas pu rédiger les leçons. Sur l’accueil, ouvre « État des conseils » pour voir pourquoi et les redemander."
        : store.progress
          ? "Claude rédige tes huit leçons. Elles arrivent en général en moins de deux heures, puis restent disponibles hors connexion."
          : "Commence le parcours : Claude rédigera alors tes huit leçons.";
  return (
    <section className="empty">
      <h2>Cette leçon n’est pas encore là</h2>
      <p>{text}</p>
    </section>
  );
}

function Quiz({ number, questions, store, onRetry }: { number: number; questions: Question[]; store: Snapshot; onRetry: () => void }) {
  const [picked, setPicked] = useState<(number | null)[]>(() => questions.map(() => null));
  const done = picked.every((p) => p !== null);
  const score = quizScore(questions, picked);
  const best = store.progress?.lessons[number] ?? 0;
  const next = LESSONS.findIndex((_, i) => !lessonPassed(store.progress, i + 1)) + 1;

  const pick = (question: number, choice: number) => {
    const answers = picked.with(question, choice);
    setPicked(answers);
    if (!store.progress || answers.includes(null)) return;
    const result = quizScore(questions, answers);
    if (result > best) void saveProgress({ ...store.progress, lessons: { ...store.progress.lessons, [number]: result } });
  };

  return (
    <section className="quiz">
      <h2>Vérifie que c’est clair</h2>
      <p className="hint">
        {questions.length} questions, {percent(ACTIVE.quizPass * 100)} de bonnes réponses pour valider la leçon. Tu peux recommencer autant que tu veux.
      </p>
      {questions.map((q, i) => {
        const choice = picked[i]!;
        return (
          <fieldset key={q.question}>
            <legend>{q.question}</legend>
            {q.choices.map((c, k) => (
              <label key={c} className={choice === null ? undefined : k === q.answer ? "right" : k === choice ? "wrong" : undefined}>
                <input type="radio" name={`q${i}`} checked={choice === k} disabled={choice !== null} onChange={() => pick(i, k)} />
                <span>
                  {c}
                  {choice !== null && k === q.answer && <small>Bonne réponse</small>}
                  {choice === k && k !== q.answer && <small>Ta réponse</small>}
                </span>
              </label>
            ))}
            <p role="status">{choice !== null && q.why}</p>
          </fieldset>
        );
      })}
      {done && (
        <div className="result" role="status">
          <h3>{score >= ACTIVE.quizPass ? "Leçon validée" : "Presque : relis la leçon, puis réessaie"}</h3>
          <p>
            {Math.round(score * questions.length)} bonnes réponses sur {questions.length}.
          </p>
          <div className="actions">
            {score >= ACTIVE.quizPass && (
              <a className="button" href={next > 0 ? lessonPath(next) : "/court-terme"} onClick={follow}>
                {next > 0 ? `Lire la leçon ${next}` : "Passer à la simulation"}
              </a>
            )}
            {score < 1 && (
              <button type="button" className="quiet" onClick={onRetry}>
                Recommencer le quiz
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
