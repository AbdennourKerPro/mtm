import { findAmounts } from "@mtm/core";
import { useSyncExternalStore } from "react";

/*
 * Les montants sont partout, jusque dans les phrases de Claude. On les repère donc dans le texte affiché,
 * et on les recouvre par un surlignage opaque (::highlight), sans toucher au contenu de la page.
 */
const KEY = "mtm-montants";
const NAME = "montants";
/** Textes généraux : leurs chiffres ne disent rien de la personne. */
const PUBLIC = ".lesson, .procedure, .ranked > ul > li > :not(.cost), .ranked > details, .ranked > .hint, .lexicon, .definition";

export const canHide = "highlights" in CSS && typeof Highlight === "function";
let setting = canHide && localStorage.getItem(KEY) === "masqués";
/** Un toucher montre tout, jusqu'à ce qu'on quitte l'application. */
let peeking = false;
let ranges: Range[] = [];
const listeners = new Set<() => void>();
const hidden = () => setting && !peeking;

function cover() {
  ranges = [];
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const found = findAmounts(node.nodeValue!);
    if (found.length === 0 || node.parentElement!.closest(PUBLIC)) continue;
    for (const [start, end] of found) {
      const range = new Range();
      range.setStart(node, start);
      range.setEnd(node, end);
      ranges.push(range);
    }
  }
  CSS.highlights.set(NAME, new Highlight(...ranges));
}
// Appelé avant l'affichage de chaque changement : un montant n'apparaît jamais, même un instant.
const observer = new MutationObserver(cover);

function apply() {
  document.documentElement.classList.toggle("hide-amounts", hidden());
  observer.disconnect();
  if (hidden()) {
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    cover();
  } else {
    ranges = [];
    CSS.highlights.delete(NAME);
  }
  for (const listener of listeners) listener();
}

export function startAmounts() {
  if (!canHide) return;
  document.addEventListener(
    "click",
    (e) => {
      const touched = ranges.some(
        (r) =>
          r.startContainer.parentElement === e.target &&
          [...r.getClientRects()].some((b) => e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom),
      );
      if (!hidden() || !touched) return;
      // Ce toucher ne sert qu'à montrer : il ne suit pas le lien et n'appuie pas sur le bouton.
      e.preventDefault();
      e.stopPropagation();
      peeking = true;
      apply();
    },
    true,
  );
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || !peeking) return;
    peeking = false;
    apply();
  });
  if (setting) apply();
}

function toggle() {
  setting = !hidden();
  peeking = false;
  if (setting) localStorage.setItem(KEY, "masqués");
  else localStorage.removeItem(KEY);
  apply();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function AmountsToggle() {
  const isHidden = useSyncExternalStore(subscribe, hidden);
  if (!canHide) return null;
  return (
    <>
      <button type="button" className="link amounts-toggle" onClick={toggle}>
        {isHidden ? "Afficher les montants" : "Masquer les montants"}
      </button>
      {isHidden && <p className="hint amounts-hint">Touche un montant pour tout voir jusqu’à ce que tu quittes MTM.</p>}
    </>
  );
}
