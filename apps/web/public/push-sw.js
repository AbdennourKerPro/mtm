// Chargé par le service worker de l'application : affiche les notifications de MTM et ouvre le bon écran.
self.addEventListener("push", (event) => {
  let message = null;
  try {
    message = event.data?.json();
  } catch {
    // Chrome exige une notification visible, même si le contenu est illisible.
  }
  const { title = "MTM", text = "Du nouveau dans ton carnet.", link = "/carnet", key } = message ?? {};
  event.waitUntil(self.registration.showNotification(title, { body: text, tag: key, lang: "fr", icon: "/icon-192.png", badge: "/badge-96.png", data: { link } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.link ?? "/", self.location.origin);
  // Un message ne peut ouvrir que MTM.
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then(async (windows) => {
      const [open] = windows;
      if (!open) return self.clients.openWindow(url.href);
      await open.focus();
      open.postMessage({ open: url.pathname });
    }),
  );
});
