// Farewell service worker: shows the "your turn" alert sent by the turn-alerts worker (empty push) and reopens the game.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  e.waitUntil(self.registration.showNotification('Farewell: your turn', {body: 'The crew is waiting for you on the space station.', tag: 'farewell-turn', renotify: true, icon: 'icon-192.png', badge: 'icon-192.png'}));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(cs => {
    for(const c of cs){ if('focus' in c) return c.focus(); }
    return self.clients.openWindow('./?resume=1');
  }));
});
