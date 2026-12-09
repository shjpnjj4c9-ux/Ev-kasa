// Ev Kasa servis çalışanı — sürüm 4
// Önce internetten en yeni dosyayı dener, internet yoksa kayıtlı kopyayı açar.
const CACHE = 'ev-kasa-v4';
const ASSETS = ['./', './index.html', './app.js?v=4', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(ASSETS.map(u => fetch(new Request(u, { cache: 'reload' })).then(r => r.ok ? c.put(u, r) : null).catch(() => null))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000));
      // Adresi yeniden kurarak iste: sayfa açılış isteklerinde de çalışır, tarayıcı önbelleğini atlar.
      const res = await Promise.race([fetch(req.url, { cache: 'no-store', credentials: 'same-origin' }), timeout]);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      return (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true })) ||
        (req.mode === 'navigate' ? (await cache.match('./index.html')) || Response.error() : Response.error());
    }
  })());
});
