// Change VERSION whenever you upload new files, so both phones pick up the update.
const VERSION = 'budget-12', LIB = 'budget-lib-2';
const FILES = ['./','index.html','styles.css','theme.js','app.js','core.js','store.js','sync.js','sample.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-180.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('budget-')&&x!==VERSION&&x!==LIB).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin === location.origin) e.respondWith(caches.match(e.request,{ignoreSearch:true,cacheName:VERSION}).then(r=>r||fetch(e.request)));
  else if (u.hostname === 'cdn.jsdelivr.net') e.respondWith(caches.open(LIB).then(async c=>{ const h=await c.match(e.request); if (h) return h; const r=await fetch(e.request); if (r.ok) c.put(e.request,r.clone()); return r; }));
});
