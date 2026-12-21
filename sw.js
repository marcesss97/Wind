/* Obudir – Hintergrunddienst für Mitteilungen und Offline-Karten. Gehört neben index.html.
   App-Seiten: immer zuerst frisch vom Server, nur ohne Netz aus dem Zwischenspeicher.
   Kartenkacheln: zuerst aus den offline gespeicherten Ausschnitten (Cache «obudir-tiles-1», gefüllt von der App), sonst Netz. */
'use strict';
// App-Seiten gleich beim Einrichten ablegen, damit die App auch ohne Netz startet
self.addEventListener('install', (e) => e.waitUntil(caches.open('obudir-app-1')
  .then((c) => Promise.all(['./', './index.html', './skitouren.html'].map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
  .then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const TILES = 'obudir-tiles-1', APP = 'obudir-app-1';
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  let u;
  try { u = new URL(r.url); } catch (x) { return; }
  if (r.mode === 'navigate' && u.origin === self.location.origin) {
    e.respondWith((async () => {
      try {
        const res = await fetch(r);
        if (res.ok) { const c = await caches.open(APP); c.put(u.pathname, res.clone()).catch(() => {}); }
        return res;
      } catch (x) {
        const c = await caches.open(APP), scope = new URL(self.registration.scope).pathname;
        return (await c.match(u.pathname)) || (await c.match(scope)) || (await c.match(scope + 'index.html')) || Response.error();
      }
    })());
    return;
  }
  if (u.origin !== self.location.origin && r.destination === 'image') {
    e.respondWith(caches.open(TILES).then((c) => c.match(r.url)).then((hit) => hit || fetch(r)).catch(() => fetch(r)));
  }
});

// Mitteilung der GitHub-Aktion anzeigen: { title, body, tag, url, ts }
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  if (!d || typeof d !== 'object') d = {};
  const opts = {
    body: String(d.body || '').slice(0, 600),
    icon: 'apple-touch-icon.png',
    badge: 'apple-touch-icon.png',
    data: { url: typeof d.url === 'string' ? d.url : './' },
    timestamp: Number.isFinite(d.ts) ? d.ts : Date.now(),
  };
  if (d.tag) { opts.tag = String(d.tag).slice(0, 64); opts.renotify = true; }
  e.waitUntil(self.registration.showNotification(String(d.title || 'Obudir').slice(0, 120), opts));
});

// Antippen: offene App nach vorne holen und zur Meldung springen, sonst die App öffnen
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const raw = (e.notification.data && e.notification.data.url) || './';
  let url;
  try { url = new URL(raw, self.registration.scope); } catch (x) { url = new URL('./', self.registration.scope); }
  if (url.origin !== self.location.origin) url = new URL('./', self.registration.scope);
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (!c.url.startsWith(self.registration.scope)) continue;
      try { await c.focus(); } catch (x) { /* egal */ }
      c.postMessage({ k: 'nav', hash: url.hash || '#/' });
      return;
    }
    await self.clients.openWindow(url.href);
  })());
});
