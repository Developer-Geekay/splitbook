const CACHE = 'splitbook-v1';   // the deploy workflow stamps a new name on every release
const DEV = CACHE.endsWith('-v1');   // an unstamped (local) copy prefers the network, so edits show on reload
const SRC = ['core', 'icons', 'data', 'accounts', 'sync', 'backup', 'recurring', 'format', 'categories', 'receipts', 'dialogs', 'datepicker', 'views', 'cards', 'notify', 'forms', 'people', 'owing', 'share', 'liabilities', 'subs', 'insurance', 'assets', 'invest', 'reminders', 'pf', 'settings', 'guide', 'voice-ui', 'insights', 'budget', 'refresh', 'main'];
const SHELL = ['./', 'index.html', 'styles.css', ...SRC.map(n => `src/${n}.js`), 'i18n.js', 'voice.js', 'config.js', 'manifest.webmanifest',
  'fonts/inter-latin-wght-normal.woff2', 'fonts/inter-latin-ext-wght-normal.woff2', 'fonts/firjar-latin-wght-normal.woff2', 'fonts/firjar-latin-ext-wght-normal.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
  if (!self.registration.active) self.skipWaiting();            // first install activates at once; updates wait for the user's OK
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // Google APIs: network only
  // A release serves exactly the files it was installed with: new code arrives only with a new worker, after the user taps Update.
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit && !DEV) return hit;
    const res = await fetch(req, { cache: 'no-cache' }).catch(() => null);
    if (res && res.ok) { cache.put(req, res.clone()); return res; }
    return hit || res || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
