/* The second frontend's service worker (spec 031, research R3). It exists
 * only to remove itself, and with it the current frontend's worker.
 *
 * A browser that ran the current frontend on this address keeps that worker,
 * which answers asset requests from its own cache. The browser asks for
 * /sw.js again on each navigation (the server marks it no-cache), so serving
 * this file under the same name is what replaces the old worker: it takes
 * over at once, deletes every cache, unregisters, and reloads the pages it
 * controls so they load without any worker in between. Without it, /sw.js
 * would fall through to index.html, which a browser refuses as a worker, and
 * the old one would stay. When NIGARI_NEXT is turned off, the current
 * frontend registers its own worker again on the next load. */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      const windows = await self.clients.matchAll({ type: 'window' });
      for (const client of windows) client.navigate(client.url);
    })(),
  );
});
