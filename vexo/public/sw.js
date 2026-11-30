// Vexo service worker: shows push notifications while Vexo is closed (computers,
// Android browsers, and iPhone when Vexo is added to the Home Screen), and opens
// the conversation when one is tapped. It does not cache pages.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = {};
  }
  const d = payload.data || {};
  const n = payload.notification || {};
  const url = typeof d.url === 'string' && d.url.charAt(0) === '/' ? d.url : '/channels/@me';
  event.waitUntil(
    (async () => {
      // Vexo is open and in front: it shows the message itself.
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (wins.some((w) => w.visibilityState === 'visible' && w.focused)) return;
      await self.registration.showNotification(d.title || n.title || 'Vexo', {
        body: d.body || n.body || '',
        tag: d.tag || url,
        renotify: true,
        icon: '/icon-192.png',
        badge: '/badge-96.png',
        data: { url },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/channels/@me';
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of wins) {
        if (new URL(w.url).origin !== self.location.origin) continue;
        await w.focus().catch(() => {});
        w.postMessage({ type: 'vexo:open', url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
