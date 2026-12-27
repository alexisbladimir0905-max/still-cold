// Works without internet: during a cut the router is usually off too. vite.config.js fills in the file list and version.
const V = '__VERSION__', F = __FILES__;
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // A page address may carry a password-reset token, so pages are never stored under their own address.
  const page = e.request.mode === 'navigate';
  e.respondWith(fetch(e.request).then(r => { if (r.ok && !page) { const k = r.clone(); caches.open(V).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(page ? (u.pathname === '/two.html' ? u.pathname : '/') : e.request, { ignoreSearch: true }).then(r => r || Response.error()))); });
