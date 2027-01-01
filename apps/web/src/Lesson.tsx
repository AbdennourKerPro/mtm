import { ACTIVE, type CourseId, courseOf, coursePath, COURSES, courseText, type Lesson, lessonPassed, LESSONS, nextCourse, quizScore, type Question, type Section } from "@mtm/core";
import { useState } from "react";
import { lessonPath } from "./Active.tsx";
import { Source } from "./Advice.tsx";
import { percent } from "./format.ts";
import { follow } from "./router.ts";
import { saveChoices, saveProgress, type Snapshot } from "./store.ts";

/** Le court terme : chaque quiz réussi compte pour passer à la simulation. */
export function LessonScreen({ number, store, askAbout }: { number: number; store: Snapshot; askAbout: (question: string) => void }) {
  const title = LESSONS[number - 1]!;
  const { progress } = store;
  const next = LESSONS.findIndex((_, i) => !lessonPassed(progress, i + 1)) + 1;
  return (
    <LessonView
      lesson={courseOf(store.advice?.facts ?? [])[number - 1]!}
      onAsk={() => askAbout(`J’ai une question sur la leçon « ${title} » : `)}
      ask="Poser une question sur cette leçon"
      rule={(count) => `${count} questions, ${percent(ACTIVE.quizPass * 100)} de bonnes réponses pour valider la leçon. Tu peux recommencer autant que tu veux.`}
      verdict={(score) => (score >= ACTIVE.quizPass ? "Leçon validée" : "Presque : relis la leçon, puis réessaie")}
      next={(score) => (score < ACTIVE.quizPass ? null : next > 0 ? { href: lessonPath(next), label: `Lire la leçon ${next}` } : { href: "/court-terme", label: "Passer à la simulation" })}
      onScore={(score) => {
        if (progress && score > (progress.lessons[number] ?? 0)) void saveProgress({ ...progress, lessons: { ...progress.lessons, [number]: score } });
      }}
    />
  );
}

/** Un cours libre : rien à valider, il est lu quand on a répondu à ses questions. */
export function CourseScreen({ id, store, askAbout }: { id: CourseId; store: Snapshot; askAbout: (question: string) => void }) {
  const { choices } = store;
  const then = nextCourse(id);
  return (
    <LessonView
      lesson={courseText(id, store.advice?.facts ?? [], store.rules)}
      onAsk={() => askAbout(`J’ai une question sur le cours « ${COURSES[id]} » : `)}
      ask="Poser une question sur ce cours"
      rule={(count) => `${count} questions, juste pour toi. Rien n’est bloqué si tu te trompes.`}
      verdict={() => "Cours terminé"}
      next={() => (then ? { href: coursePath(then), label: `Cours suivant : ${COURSES[then]}` } : { href: "/cours", label: "Revenir aux cours" })}
      onScore={() => {
        if (!choices.courses.includes(id)) void saveChoices({ ...choices, courses: [...choices.courses, id] });
      }}
    />
  );
}

interface Quizzed {
  rule: (count: number) => string;
  verdict: (score: number) => string;
  next: (score: number) => { href: string; label: string } | null;
  onScore: (score: number) => void;
}
function LessonView({ lesson, ask, onAsk, ...quiz }: { lesson: Lesson; ask: string; onAsk: () => void } & Quizzed) {
  const [attempt, setAttempt] = useState(0);
  return (
    <article className="lesson">
      <p className="lead">{lesson.intro}</p>
      {lesson.sections.map((s) => (
        <section key={s.title}>
          <h2>{s.title}</h2>
          {s.text.split(/\n+/).map((p) => (
            <p key={p}>{p}</p>
          ))}
          {s.table && <Facts table={s.table} />}
          {s.years && <Years years={s.years} />}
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
        {lesson.sources.map(({ url, readOn }) => (
          <div key={url}>
            <Source url={url} readOn={readOn} />
          </div>
        ))}
        <button type="button" className="link" onClick={onAsk}>
          {ask}
        </button>
      </div>
      <Quiz key={attempt} questions={lesson.questions} {...quiz} onRetry={() => setAttempt(attempt + 1)} />
    </article>
  );
}

/** Un petit tableau de comparaison. */
const Facts = ({ table: { caption, columns, rows } }: { table: NonNullable<Section["table"]> }) => (
  <table className="facts">
    <caption>{caption}</caption>
    <thead>
      <tr>
        {columns.map((c, i) => (c ? <th key={c} scope="col">{c}</th> : <td key={i} />))}
      </tr>
    </thead>
    <tbody>
      {rows.map(([name, ...cells]) => (
        <tr key={name}>
          <th scope="row">{name}</th>
          {cells.map((c, i) => (
            <td key={columns[i + 1]}>{c}</td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

/** Une ligne par année : le chiffre, et une barre qui part du zéro. Les pertes vont à gauche. */
function Years({ years: { caption, columns, rows } }: { years: NonNullable<Section["years"]> }) {
  const all = rows.flatMap((r) => r.values.filter((v) => v !== null));
  const [low, high] = [Math.min(0, ...all), Math.max(0, ...all)];
  const at = (v: number) => `${((v - low) / (high - low)) * 100}%`;
  return (
    <table className="years">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Année</th>
          {columns.map((c) => (
            <th key={c} scope="col">
              {c}
            </th>
          ))}
          <td />
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, values }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {values.map((v, i) => (
              <td key={columns[i]}>{v === null ? "" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${percent(Math.abs(v))}`}</td>
            ))}
            <td className="bar" aria-hidden="true">
              <span className={values[0]! < 0 ? "down" : undefined} style={{ left: at(Math.min(0, values[0]!)), right: `calc(100% - ${at(Math.max(0, values[0]!))})` }} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Quiz({ questions, rule, verdict, next, onScore, onRetry }: { questions: Question[]; onRetry: () => void } & Quizzed) {
  const [picked, setPicked] = useState<(number | null)[]>(() => questions.map(() => null));
  const done = picked.every((p) => p !== null);
  const score = quizScore(questions, picked);
  const then = next(score);

  const pick = (question: number, choice: number) => {
    const answers = picked.with(question, choice);
    setPicked(answers);
    if (!answers.includes(null)) onScore(quizScore(questions, answers));
  };

  return (
    <section className="quiz">
      <h2>Vérifie que c’est clair</h2>
      <p className="hint">{rule(questions.length)}</p>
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
          <h3>{verdict(score)}</h3>
          <p>
            Bonnes réponses : {Math.round(score * questions.length)} sur {questions.length}.
          </p>
          <div className="actions">
            {then && (
              <a className="button" href={then.href} onClick={follow}>
                {then.label}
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
