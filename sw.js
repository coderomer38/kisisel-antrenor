// Dosya listesi değişince sürümü artır.
const PREFIX = 'antrenor-', CACHE = PREFIX + 'v8';
const FILES = ['./', 'ayar.js', 'hesap.js', 'supabase.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'fonts/archivo-latin.woff2', 'fonts/archivo-latin-ext.woff2']
  // hesaplar canlı adreste kapalıyken kitaplığı boşuna indirme (ayar.js)
  .filter(f => f !== 'supabase.js' || self.location.hostname !== 'kisisel-antrenor.pages.dev');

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

// Yeni sayfa henüz kurulmamış olabilir, hazır olana kadar kısa süre bekle.
async function tell(id) {
  for (let i = 0; i < 20; i++) {
    const c = id && await self.clients.get(id);
    if (c) return c.postMessage('yeni-surum');
    await new Promise(r => setTimeout(r, 250));
  }
}

// Sayfa: kayıtlı kopya hemen açılır, yenisi arkada indirilir. Değişmişse açık sayfaya haber verilir.
async function page(e) {
  const cache = await caches.open(CACHE), hit = await cache.match('./');
  const net = fetch('./', { cache: 'no-cache' }).then(async r => {
    if (!r.ok) return r;
    const old = hit && await hit.clone().text(), now = await r.clone().text();
    if (old !== now) await cache.put('./', r.clone());
    if (old && old !== now) await tell(e.resultingClientId);
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  return hit ? hit.clone() : net;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    // Yalnızca uygulamanın kendisi. Tanıtım ve gizlilik sayfaları uygulamanın çevrimdışı kopyasının üstüne yazmasın.
    if (new URL(e.request.url).pathname.replace(/index\.html$/, '') === new URL('./', self.location).pathname) e.respondWith(page(e));
  }
  else e.respondWith(caches.open(CACHE).then(c => c.match(e.request)).then(r => r || fetch(e.request)));
});
