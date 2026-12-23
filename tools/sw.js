// Keeps Robin on the phone. Always opens the saved copy, so a slow or missing link can't hold it up.
// A new build changes VERSION: the phone fetches it in the background and shows it the next time Robin opens.
// Named by the folder it runs in, so two copies on one address never clear each other.
const VERSION = "@VERSION@", MINE = self.registration.scope + " ", CACHE = MINE + VERSION;
const FILES = ["./", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-mask.png"];
self.addEventListener("install", e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"})))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(MINE) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const key = e.request.mode === "navigate" ? "./" : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(r => r || fetch(e.request)));
});
// Tapping an SOS alert brings Robin to the front.
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: "window", includeUncontrolled: true}).then(cs => {
    const mine = cs.find(c => c.url.startsWith(self.registration.scope));
    return mine ? mine.focus() : self.clients.openWindow("./");
  }));
});
