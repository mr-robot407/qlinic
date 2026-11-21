/* Qlinik service worker: shows turn alerts and makes the app installable. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = { title: 'Qlinik', body: 'Your queue was updated.', url: '/', tag: 'qlinic' };
  try {
    data = { ...data, ...event.data.json() };
  } catch {}
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      tag: data.tag,
      renotify: true,
      requireInteraction: data.tag?.startsWith('turn'),
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      vibrate: [200, 100, 200],
      data: { url: data.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (new URL(w.url).pathname === new URL(url, self.location.origin).pathname) return w.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});

// Network only: queue data must always be live, so nothing is cached.
self.addEventListener('fetch', () => {});
