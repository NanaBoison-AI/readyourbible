// Offline: the app itself comes from the network and else from the phone. Bible books and fonts, once loaded, come from the phone.
const SHELL = "shell-1", KEPT = "kept-1";
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then(c => c.addAll(["/", "/app.js", "/style.css"]))); });
self.addEventListener("activate", e => e.waitUntil(clients.claim()));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url), own = url.origin === location.origin;
  if (e.request.method !== "GET") return;
  if ((own && url.pathname.startsWith("/bible/")) || url.host === "fonts.gstatic.com" || url.host === "fonts.googleapis.com") {
    e.respondWith(caches.open(KEPT).then(async c => (await c.match(e.request.url)) ?? fetch(e.request).then(r => { if (r.ok) c.put(e.request.url, r.clone()); return r; })));
  } else if (own && ["/", "/app.js", "/style.css"].includes(url.pathname)) {
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(SHELL).then(c => c.put(url.pathname, copy))); } return r; }).catch(() => caches.match(url.pathname)));
  }
});
