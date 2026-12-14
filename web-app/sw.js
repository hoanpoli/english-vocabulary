const CACHE_NAME = 'dd-vocab-v12';
const ASSETS = [
  './styles.css',
  './db-cache.js',
  './audio-engine.js',
  './app.js',
  './speaking-studio.js',
  './manifest.webmanifest',
  './icons/icon192.png',
  './icons/icon512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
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
  const url = event.request.url;
  // Never intercept API routes, WebSockets, HTML navigations, sw.js, Google Apps Script, or external APIs
  if (
    event.request.method !== 'GET' ||
    event.request.mode === 'navigate' ||
    url.endsWith('.html') ||
    url.endsWith('/sw.js') ||
    url.endsWith('/web-app/') ||
    url.includes('/api/') ||
    url.includes('/live') ||
    url.includes('script.google.com') ||
    url.includes('script.googleusercontent.com') ||
    url.includes('translate.google') ||
    url.includes('dictionaryapi.dev')
  ) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
