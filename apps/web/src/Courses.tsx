import { COURSE_PARTS, type CourseId, coursePath, COURSES, lessonPassed, LESSONS } from "@mtm/core";
import { lessonPath } from "./Active.tsx";
import { Lexicon } from "./Lexicon.tsx";
import { follow } from "./router.ts";
import type { Snapshot } from "./store.ts";

/** Tous les cours au même endroit : une vue d'ensemble, puis le long terme et le court terme côte à côte. */
export function CoursesScreen({ store }: { store: Snapshot }) {
  const read = store.choices.courses;
  const first = COURSE_PARTS.flatMap((p) => p.courses).find((id) => !read.includes(id));
  return (
    <div className="courses">
      <p className="lead">Quelques minutes par cours, avec de vrais chiffres et leurs sources. Lis-les dans l’ordre que tu veux.</p>
      {first && (
        <section className="beacon today">
          <h2>{read.length === 0 ? "Commence par la vue d’ensemble" : "La suite de ta lecture"}</h2>
          <p>{COURSES[first]}</p>
          <div className="actions">
            <a className="button" href={coursePath(first)} onClick={follow}>
              Lire ce cours
            </a>
          </div>
        </section>
      )}
      {COURSE_PARTS.map((part) => (
        <section key={part.title} className="lessons">
          <h2>{part.title}</h2>
          <p>{part.text}</p>
          <ol>
            {part.courses.map((id) => (
              <Line key={id} href={coursePath(id)} title={COURSES[id]} done={read.includes(id) ? "Lu" : null} />
            ))}
          </ol>
        </section>
      ))}
      <section className="lessons">
        <h2>Préparer la simulation</h2>
        <p>
          Les huit leçons du parcours court terme. Leurs quiz ouvrent la simulation avec de l’argent fictif.
          {!store.progress && (
            <>
              {" "}
              Commence d’abord le parcours dans{" "}
              <a href="/court-terme" onClick={follow}>
                Court terme
              </a>{" "}
              pour garder tes résultats.
            </>
          )}
        </p>
        <ol>
          {LESSONS.map((title, i) => (
            <Line key={title} href={lessonPath(i + 1)} title={title} done={lessonPassed(store.progress, i + 1) ? "Réussie" : null} />
          ))}
        </ol>
      </section>
      <Lexicon />
    </div>
  );
}

const Line = ({ href, title, done }: { href: string; title: string; done: string | null }) => (
  <li className={done ? "ok" : undefined}>
    <span>
      <a href={href} onClick={follow}>
        {title}
      </a>
    </span>
    {done && <small>{done}</small>}
  </li>
);

/** D'un écran vers le cours qui l'explique. */
export const CourseLink = ({ id }: { id: CourseId }) => (
  <p className="course-link">
    Pour comprendre :{" "}
    <a href={coursePath(id)} onClick={follow}>
      {COURSES[id]}
    </a>
  </p>
);
