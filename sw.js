// Network first, cached copy when offline.
const CACHE = 'medcheck-v20';
const FILES = ['./', 'index.html', 'terms.html', 'styles.css', 'js/app.js', 'js/rules.js', 'js/vault.js', 'js/waits.js', 'js/store.js', 'js/photo.js', 'js/terms.js', 'manifest.webmanifest', 'icon.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'data/sample.json',
  'fonts/atkinson-hyperlegible-next-latin.woff2', 'fonts/atkinson-hyperlegible-next-latin-ext.woff2'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES);
  // Cached even when missing (404), so sample mode also works offline.
  await cache.put('data/meds.enc', await fetch('data/meds.enc'));
})()));

// Drop caches left by older versions.
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
})()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Ask the server each time, or the browser may reuse an old copy for a while after an update.
      const res = await fetch(e.request, { cache: 'no-cache' });
      if (res.ok) await cache.put(e.request, res.clone());
      return res;
    } catch {
      return (await cache.match(e.request)) ?? Response.error();
    }
  })());
});
