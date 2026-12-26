import { type MouseEvent, useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
};

export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname);

/** Navigation interne ; les clics modifiés (nouvel onglet) gardent leur effet normal. */
export function follow(e: MouseEvent<HTMLAnchorElement>) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (e.currentTarget.pathname === location.pathname) return;
  history.pushState(null, "", e.currentTarget.href);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}
