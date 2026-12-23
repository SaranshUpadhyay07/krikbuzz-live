const version = "krikbuzz-v1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const c = await caches.open(version),
        page = await fetch("/");
      const html = await page.clone().text();
      await c.addAll([
        "/mark.svg",
        "/manifest.webmanifest",
        ...Array.from(
          html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g),
          (m) => m[1],
        ),
      ]);
      await c.put("/", page);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (
    url.origin !== location.origin ||
    url.pathname.startsWith("/api/") ||
    e.request.method !== "GET"
  )
    return;
  e.respondWith(
    (async () => {
      try {
        const response = await fetch(e.request);
        if (response.ok)
          await (await caches.open(version)).put(e.request, response.clone());
        return response;
      } catch {
        return (await caches.match(e.request)) || Response.error();
      }
    })(),
  );
});
self.addEventListener("push", (e) =>
  e.waitUntil(
    self.registration.showNotification("Wicket! • Krikbuzz Live", {
      body: e.data.text(),
      icon: "/mark.svg",
    }),
  ),
);
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow("/"));
});
