/* Bioskop — service worker: cache-first untuk aplikasi, jaringan untuk sisanya */
const VERSION = 'bioskop-v54';
/* Pustaka subtitle lokal (besar): cache terpisah, tidak ikut terhapus saat VERSION naik. Bila folder vendor/ dibangun ulang, ganti nama ini (vendor-v2, dst). */
const VENDOR_CACHE = 'vendor-v1';
const VENDOR = ['./vendor/transformers.web.min.js', './vendor/ort-wasm-simd-threaded.mjs', './vendor/ort-wasm-simd-threaded.wasm'];
const CORE = [
  './', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png',
  './icons/maskable-192.png', './icons/maskable-512.png',
  './icons/apple-touch-icon.png', './icons/favicon-32.png', './sub-worker.js'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })));
    // vendor/ dicache bila ada (tidak wajib: bila belum ada, pustaka diambil dari jsDelivr)
    const v = await caches.open(VENDOR_CACHE);
    await Promise.allSettled(VENDOR.map(async u => {
      if (await v.match(u)) return;
      const r = await fetch(u, { cache: 'reload' });
      if (r && r.ok) await v.put(u, r);
    }));
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => (k.startsWith('bioskop-') || k.startsWith('cermin-')) && k !== VERSION).map(k => caches.delete(k)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.enable(); } catch {} }
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
  // Layar "Cek siap tayang" menanyakan versi yang sedang aktif lewat saluran pesan
  else if (e.data === 'VERSION' && e.ports && e.ports[0]) e.ports[0].postMessage({ version: VERSION, vendor: VENDOR_CACHE });
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'cdn.jsdelivr.net') {           // pustaka subtitle: cache dulu, jaringan bila belum ada
    e.respondWith((async () => {
      const cache = await caches.open('cdn-v1');
      const hit = await cache.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      if (r && r.ok) cache.put(req, r.clone());
      return r;
    })());
    return;
  }
  if (url.origin !== location.origin) return;          // video tautan eksternal tidak dicache
  if (req.headers.has('range')) return;                // jangan ganggu streaming video

  // Pustaka subtitle lokal: cache dulu tanpa unduh ulang (berkas besar)
  if (url.pathname.includes('/vendor/')) {
    e.respondWith((async () => {
      const v = await caches.open(VENDOR_CACHE);
      const hit = await v.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const r = await fetch(req);
      if (r && r.ok) v.put(req, r.clone());
      return r;
    })());
    return;
  }

  // Navigasi: halaman aplikasi dari cache (abaikan query), perbarui di latar belakang
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const cached = (await cache.match('./index.html')) || (await cache.match(req, { ignoreSearch: true })) || (await caches.match('./index.html'));
      const refresh = (async () => {
        try {
          const r = (await e.preloadResponse) || await fetch('./index.html', { cache: 'no-cache' });
          if (r && r.ok) await cache.put('./index.html', r.clone());
          return r;
        } catch { return null; }
      })();
      if (cached) { e.waitUntil(refresh); return cached; }
      const net = await refresh;
      return net || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
    return;
  }

  // Aset lain: stale-while-revalidate
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req);
    const net = fetch(req).then(r => { if (r && r.ok) cache.put(req, r.clone()); return r; }).catch(() => null);
    if (cached) { e.waitUntil(net); return cached; }
    return (await net) || new Response('', { status: 504 });
  })());
});
