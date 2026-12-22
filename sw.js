const CACHE_NAME = 'samee-quiz-v4.10.0';

const CORE_ASSETS = [
  './',
  './index.html',
  './dashboard.html',
  './editor.html',
  './manifest.json',
  './css/style.css?v=4.10.0',
  './js/config.js',
  './js/api.js',
  './js/util.js',
  './js/analytics.js',
  './js/codec.js',
  './js/share.js',
  './js/send.js',
  './js/layout.js',
  './js/pwa.js',
  './js/quiz.js?v=4.10.0',
  './js/dashboard.js?v=4.10.0',
  './js/editor.js?v=4.10.0',
  './assets/samee-quiz-logo.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/favicon.png',
  './tests/index.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isSameOrigin = url.origin === self.location.origin;

  // Network-first cho đề JSON & giao diện để luôn nhận bản cập nhật mới nhất khi có mạng
  const isDynamic =
    isSameOrigin &&
    (req.mode === 'navigate' ||
      url.pathname.endsWith('.json') ||
      url.pathname.endsWith('.html') ||
      url.pathname.endsWith('.js') ||
      url.pathname.endsWith('.css'));

  if (isDynamic) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  // Cache-first cho ảnh, icon, font và thư viện KaTeX / Chart.js
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
    })
  );
});
