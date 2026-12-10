// Only shows notifications. It stores nothing and never touches the app's own requests.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || "Tally", { body: m.body || "Open Tally to see what’s new.", icon: "/apple-icon", tag: m.open || "today", data: { open: m.open || "today" } }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const open = e.notification.data.open;
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(async (list) => {
    if (!list.length) return self.clients.openWindow(`/?open=${encodeURIComponent(open)}`);
    list[0].postMessage({ open });
    return list[0].focus();
  }));
});
