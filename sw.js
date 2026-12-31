// Dosya listesi değişince sürümü artır.
const PREFIX = 'antrenor-', CACHE = PREFIX + 'v3';
const FILES = ['./', 'ayar.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'fonts/archivo-latin.woff2', 'fonts/archivo-latin-ext.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // Aynı adresteki diğer sitelerin önbelleğine dokunma.
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Sayfa: önce internet (en fazla 3 sn), olmazsa kayıtlı kopya.
async function page(e) {
  const cache = await caches.open(CACHE);
  const net = fetch(e.request.url, { cache: 'no-cache' }).then(async r => {
    if (r.ok) await cache.put('./', r.clone());
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  const slow = new Promise(res => setTimeout(res, 3000));
  try {
    const r = await Promise.race([net, slow]);
    if (r && r.ok) return r;
  } catch (_) {}
  return (await cache.match('./')) || net;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    // Yalnızca uygulamanın kendisi. Tanıtım ve gizlilik sayfaları uygulamanın çevrimdışı kopyasının üstüne yazmasın.
    if (new URL(e.request.url).pathname.replace(/index\.html$/, '') === new URL('./', self.location).pathname) e.respondWith(page(e));
  }
  else e.respondWith(caches.open(CACHE).then(c => c.match(e.request)).then(r => r || fetch(e.request)));
});
