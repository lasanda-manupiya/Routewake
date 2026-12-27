// RouteWake web version: keeps the app's own files on the phone so it opens without signal.
// Raise the number whenever a file in FILES changes.
const CACHE = 'routewake-app-2';
const FILES = ['./', 'app.css', 'app.js', 'core.js', 'manifest.webmanifest', 'media/alarm.m4a', 'media/chime.m4a',
  'icons/icon-192.png', 'icons/apple-touch-icon.png', 'vendor/maplibre-gl.css', 'vendor/maplibre-gl.mjs', 'vendor/maplibre-gl-worker.mjs'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('routewake-app-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Only our own files: maps, search, stops and adverts go straight to the network.
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith('/app/')) return;
  // Safari asks for sound in parts; let it have the real thing.
  if (e.request.headers.has('range')) return;
  if (url.pathname.endsWith('/config.json')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put('./', copy)); }
      return r;
    }).catch(() => caches.match('./')));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
