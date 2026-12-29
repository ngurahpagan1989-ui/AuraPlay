const CACHE_NAME = 'auraplay-pwa-v3';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  // Never intercept byte-range media requests
  if (request.headers.has('range')) return;

  const url = new URL(request.url);
  // Only cache same-origin requests (leave blob:, data:, external fonts safe)
  if (url.origin !== self.location.origin) return;

  // Skip Vite dev server internal endpoints
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return;
  }

  // Navigation requests: network-first (bypassing stale HTTP cache) with cached index fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((c) => c.put('./index.html', copy))
                .catch(() => {})
            );
          }
          return res;
        })
        .catch(async () => {
          const fallback =
            (await caches.match('./index.html')) || (await caches.match('./'));
          return (
            fallback ||
            new Response('AuraPlay sedang offline. Buka kembali saat terhubung internet.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  // Static assets (JS/CSS/PNG): stale-while-revalidate for instant offline open + fresh updates
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches
              .open(CACHE_NAME)
              .then((c) => c.put(request, copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(() => cached || new Response('', { status: 504 }));

      if (cached) {
        event.waitUntil(networkFetch);
        return cached;
      }
      return networkFetch;
    })
  );
});
