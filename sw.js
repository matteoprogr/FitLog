const prefix = 'fitlog-shell-';
const cacheName = prefix + '139';
const shell = [
  './', './index.html', './style.css', './app.js', './storage.js', './timer.js', './meal-plan.js', './imports.js', './shopping-list.js', './shopping-categories.js',
  './workout-design.js', './workout-planning.js', './manifest.webmanifest', './icons/fitlog-180.png', './icons/fitlog-192.png',
  './icons/fitlog-512.png', './icons/fitlog-maskable-512.png'
];
const appFiles = new Set(shell.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  url.hash = '';
  if (request.method !== 'GET' || !appFiles.has(url.href)) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(url.href, response.clone());
      return response;
    } catch (error) {
      const saved = await cache.match(url.href);
      if (!saved) throw error;
      return saved;
    }
  }));
});
