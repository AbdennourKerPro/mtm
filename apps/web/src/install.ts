import { useEffect, useState } from "react";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

// L'événement peut arriver avant le premier rendu : on l'écoute dès le chargement.
let pending: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  pending = e as InstallPromptEvent;
  notify();
});
window.addEventListener("appinstalled", () => {
  pending = null;
  notify();
});

export function useInstall() {
  const [, render] = useState(0);
  useEffect(() => {
    const l = () => render((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return {
    installed: matchMedia("(display-mode: standalone)").matches,
    install: pending
      ? async () => {
          await pending?.prompt();
          pending = null;
          notify();
        }
      : null,
  };
}
