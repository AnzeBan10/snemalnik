/* SnemalniZapiski: najprej omrežje (vedno najnovejša različica), brez povezave pa shranjena kopija. */
const V = 'snemalnizapiski-v27';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && !k.startsWith('snem-tts-')).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;   // Gemini in ostalo gre neposredno
  if (u.pathname.indexOf('/video/') >= 0) return;   // video gre neposredno (delni odgovori)
  if (u.pathname.indexOf('/tts/') >= 0 && !/worker\.js$|\.json$/.test(u.pathname)) {   // veliki datoteki glasu: enkrat prenesemo, potem iz shrambe
    e.respondWith(caches.open('snem-tts-v1').then(c => c.match(r).then(m => m || fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }))));
    return;
  }
  e.respondWith(fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; })
    .catch(() => caches.match(r).then(m => m || caches.match('./index.html'))));
});
