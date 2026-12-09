// Service worker sederhana: aplikasi tetap terbuka (tampilan dasar) saat sinyal jelek.
// Data Supabase TIDAK disimpan di cache supaya selalu terbaru.
const CACHE = 'rep-shell-v1';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.add('/'))); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok && (r.mode === 'navigate' || /\.(js|css|png|svg|woff2?)$/.test(r.url))) { const c = res.clone(); caches.open(CACHE).then(x => x.put(r, c)); }
    return res;
  }).catch(() => caches.match(r).then(m => m || caches.match('/'))));
});
