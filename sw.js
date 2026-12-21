// Keeps the app opening when the phone is offline. Online, files always come fresh
// from the server; the saved copy is only the fallback. Drafting still needs a connection.
// Bump CACHE when the list of files changes.
const CACHE = 'after-class-v46';
const ASSETS = ['./', 'index.html', 'app.js', 'platform.js', 'student.html', 'student.js', 'sheetmd.js', 'sheet.js', 'accent.js', 'native.js', 'fresh.js', 'ui.css', 'ui-motion.js', 'vendor/motion.js', 'fonts/CalSansTextUI.woff2', 'fonts/CalSansVF.woff2', 'icons/a/orange-180.png', 'icons/a/orange-192.png', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (new URL(req.url).pathname.includes('/api/')) return;   // account data is never served from the saved copy
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (e) {
        const saved = await cache.match(req, { ignoreSearch: true });
        if (saved) return saved;
        if (req.mode !== 'navigate') return Response.error();        // a script or picture that can't be fetched is simply missing
        const path = new URL(req.url).pathname;                       // offline: the tutor's page for the front door, the student page for everything else
        return (await cache.match(/\/(index\.html)?$/.test(path) ? 'index.html' : 'student.html')) || Response.error();
      }
    })
  );
});
