// Seth Data Hub service worker: lets the page open from the home screen
// even on a weak connection, and shows top-up reminders. Always tries the
// network first so prices and page updates show straight away. Never touches
// payment or tracking calls.
const CACHE = "sdh-v27";
const META = "sdh-meta"; // last bundle name and which joke is next
const BRIDGE = "https://seth-data-hub-bridge.eth--ata--ub--ridge.workers.dev";
const SHELL = ["./", "manifest.webmanifest", "img/mtn.png", "img/telecel.png", "img/at.png", "icons/icon-192.png", "icons/apple-touch-icon.png", "icons/favicon.png"];

// Top-up reminders, one every 4 days. A different one each time so they stay
// fun: a laugh, the fear of running out, and how easy it is to fix.
// {b} is the last bundle bought, e.g. "MTN 10GB".
const JOKES = [
  ["Your data is on its last card", "Before it dies in the middle of a video, get {b} again in one tap."],
  ["Hotspot beggars are everywhere", "Don't join them. Top up in 5 seconds and keep your respect."],
  ["Your bundle sent a message", "It says: \"I'm tired, please replace me.\" {b} is one tap away."],
  ["Quick check on you", "Is your data still alive, or should we inform the family?"],
  ["Imagine this", "Data finishes right in the middle of a voice note. Let's not allow it."],
  ["4 days of scrolling. Well done.", "Your data worked hard. Give it a fresh start with {b}."],
  ["Plot twist", "Your data has been finishing quietly while you scroll. Check it before it ghosts you."],
  ["Don't let 0MB catch you", "Keep chatting, streaming and posting. Your number is saved, just pay."],
  ["Data or \"please share your hotspot\"?", "The choice is yours. One costs pride, the other costs one tap."],
  ["MoMo is ready. Are you?", "Tap, approve, done. {b} lands in minutes."],
];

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
  if (url.pathname.endsWith(".mp4")) { // big file: use the saved copy, so it is only downloaded once
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { if (res.status === 200) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })));
    return;
  }
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok && !res.redirected) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req.mode === "navigate" ? "./" : req, copy)); }
      return res;
    }).catch(() => caches.match(req.mode === "navigate" ? "./" : req, { ignoreSearch: true }))
  );
});

// Pushes carry no text. Ask the bridge what this one is: a partner offer or
// a top-up reminder. If the bridge can't be reached, show a reminder.
async function inbox() {
  try {
    const sub = await self.registration.pushManager.getSubscription();
    if (!sub) return { kind: "remind" };
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(BRIDGE + "/inbox", { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ endpoint: sub.endpoint }), signal: ctl.signal });
    return await r.json();
  } catch { return { kind: "remind" }; }
}
const ev = (t, k) => fetch(BRIDGE + "/e", { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ t, k, s: "push" }), keepalive: true }).catch(() => {});

async function showReminder() {
  let label = "", n = 0;
  const meta = await caches.open(META).catch(() => null);
  try { const r = meta && await meta.match("last"); if (r) label = (await r.json()).label || ""; } catch {}
  try { const r = meta && await meta.match("joke"); if (r) n = (+(await r.text()) || 0); } catch {}
  if (meta) await meta.put("joke", new Response(String(n + 1))).catch(() => {});
  const [title, body] = JOKES[n % JOKES.length];
  await self.registration.showNotification(title, {
    body: body.replace("{b}", label || "your data"),
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
    tag: "topup",
    data: { url: "./?again=1&s=reminder" },
    actions: [{ action: "buy", title: "Top me up" }, { action: "later", title: "I still have data" }],
  });
}

self.addEventListener("push", e => {
  e.waitUntil((async () => {
    const m = await inbox();
    if (m.kind === "partner" && m.partner && /^https:\/\//.test(m.partner.link || "")) {
      const p = m.partner;
      await self.registration.showNotification(p.title, {
        body: "Sponsored" + (p.text ? " · " + p.text : ""),
        icon: p.img || "icons/icon-192.png",
        badge: "icons/icon-192.png",
        tag: "partner",
        data: { partner: p.id, url: p.link },
      });
      await ev("pview", p.id);
      return;
    }
    await showReminder();
  })());
});

// "I still have data": no page opens, we just ask again in 2 days.
async function tellBridge(path) {
  const sub = await self.registration.pushManager.getSubscription();
  if (sub) await fetch(BRIDGE + path, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
}

self.addEventListener("notificationclick", e => {
  e.notification.close();
  if (e.action === "later") { e.waitUntil(tellBridge("/remind/later")); return; }
  const d = e.notification.data || {};
  if (d.partner) { e.waitUntil(Promise.all([ev("ptap", d.partner), clients.openWindow(d.url)])); return; }
  e.waitUntil(clients.openWindow(new URL(e.notification.data.url, self.registration.scope).href));
});
