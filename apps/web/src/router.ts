import { type MouseEvent, useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
};

/** Une application installée ou un favori peut encore ouvrir les adresses d'avant les réorganisations. */
const MOVED: Record<string, string> = { "/portefeuille": "/comptes", "/journal": "/historique", "/indicateurs": "/", "/plan": "/long-terme" };
const moved = MOVED[location.pathname];
if (moved) history.replaceState(null, "", moved + location.search);

export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname);

export function go(path: string) {
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

/** Navigation interne ; les clics modifiés (nouvel onglet) gardent leur effet normal. */
export function follow(e: MouseEvent<HTMLAnchorElement>) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (e.currentTarget.pathname === location.pathname) return;
  go(e.currentTarget.href);
}
