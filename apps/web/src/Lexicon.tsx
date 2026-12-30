import { LEXICON, type Word } from "@mtm/core";
import { useState } from "react";
import { Dialog } from "./Form.tsx";

/** Un mot technique qu'on peut toucher pour lire sa définition. */
export function Term({ word, children }: { word: Word; children?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="term" onClick={() => setOpen(true)}>
        {children ?? word}
      </button>
      {open && (
        <Dialog title={word} onClose={() => setOpen(false)}>
          <p className="definition">{LEXICON[word]}</p>
        </Dialog>
      )}
    </>
  );
}

export function Lexicon() {
  return (
    <details className="lexicon">
      <summary>Les mots à connaître</summary>
      <dl>
        {(Object.keys(LEXICON) as Word[])
          .sort((a, b) => a.localeCompare(b, "fr"))
          .map((w) => (
            <div key={w}>
              <dt>{w}</dt>
              <dd>{LEXICON[w]}</dd>
            </div>
          ))}
      </dl>
    </details>
  );
}
