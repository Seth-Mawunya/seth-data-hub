// Seth Data Hub service worker: lets the page open from the home screen
// even on a weak connection, and shows top-up reminders. Always tries the
// network first so prices and page updates show straight away. Never touches
// payment or tracking calls.
const CACHE = "sdh-v3";
const META = "sdh-meta"; // last bundle name, for the reminder text
const SHELL = ["./", "manifest.webmanifest", "img/mtn.png", "img/telecel.png", "img/at.png", "icons/icon-192.png", "icons/apple-touch-icon.png", "icons/favicon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== META).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // bridge, Paystack, fonts: straight to network
  if (url.pathname.endsWith("/admin") || url.pathname.endsWith("/admin.html")) return; // owner page: always live
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok && !res.redirected) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req.mode === "navigate" ? "./" : req, copy)); }
      return res;
    }).catch(() => caches.match(req.mode === "navigate" ? "./" : req, { ignoreSearch: true }))
  );
});

self.addEventListener("push", e => {
  e.waitUntil((async () => {
    let label = "";
    try { const r = await (await caches.open(META)).match("last"); if (r) label = (await r.json()).label || ""; } catch {}
    await self.registration.showNotification("Time to top up?", {
      body: label ? `Buy ${label} again in one tap.` : "Buy your data again in one tap.",
      icon: "icons/icon-192.png",
      tag: "topup",
      data: { url: "./?again=1&s=reminder" },
    });
  })());
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.openWindow(new URL(e.notification.data.url, self.registration.scope).href));
});
