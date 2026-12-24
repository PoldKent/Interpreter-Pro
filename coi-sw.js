// Service worker de la aplicación. Hace dos cosas:
//
// 1. Aislamiento de origen (cross-origin isolation). GitHub Pages no permite añadir cabeceras HTTP; aquí se añaden COOP
//    y COEP a las respuestas de la propia página. Con ellas el navegador habilita SharedArrayBuffer y el motor de
//    reconocimiento puede usar varios núcleos de la CPU.
// 2. Copia para abrir la aplicación sin conexión. Los archivos de la página se piden siempre primero al servidor (así
//    una versión nueva se usa al momento) y se guarda una copia, que solo se usa si no hay conexión. Las bibliotecas de
//    la CDN llevan la versión en la dirección y no cambian nunca: se guardan la primera vez y después se leen de ahí.
//    Los modelos no pasan por aquí: cada motor guarda los suyos (js/download.js, js/local-mt.js).
const CACHE = 'interpreter-pro-app-v1'; // también en js/data-reset.js
const CDN = /^https:\/\/cdn\.jsdelivr\.net\/npm\/(@huggingface\/)?[a-z-]+@\d+\.\d+\.\d+(\/|$)/;
// No se copian: los modelos del traductor (tienen su propia caché) ni los audios de la prueba de precisión.
const SKIP = /\.(gz|wav|zip)$/i;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  // La ayuda se guarda desde el principio: los avisos enlazan a ella y puede hacer falta justo sin conexión.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all([c.add('ayuda.html'), c.add('help.html')])).catch(() => {}));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

function isolate(res) {
  if (!res || res.status === 0 || res.type === 'opaque') return res;
  const headers = new Headers(res.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

// Guarda la copia sin parámetros en la dirección. Si el archivo no cambió (misma ETag), no se vuelve a escribir.
async function keep(url, res) {
  try {
    const cache = await caches.open(CACHE);
    const old = await cache.match(url);
    const tag = res.headers.get('etag');
    if (old && tag && old.headers.get('etag') === tag) { if (res.body) res.body.cancel(); return; }
    await cache.put(url, res);
  } catch (e) { /* disco lleno o navegación privada: solo se pierde el uso sin conexión */ }
}

async function own(e, req, url) {
  // Quien pide «no-store» quiere la respuesta real del servidor (por ejemplo, la búsqueda de actualizaciones).
  const store = req.method === 'GET' && req.cache !== 'no-store' && !req.headers.has('range') && !SKIP.test(url.pathname);
  const key = url.origin + url.pathname;
  try {
    const res = await fetch(req.mode === 'navigate' ? req : new Request(req, { cache: req.cache === 'no-store' ? 'no-store' : 'no-cache' }));
    if (store && res.status === 200 && res.type === 'basic' && !res.redirected) e.waitUntil(keep(key, res.clone()));
    return isolate(res);
  } catch (err) {
    const copy = store && await caches.match(key, { cacheName: CACHE }).catch(() => null);
    if (copy) return isolate(copy);
    throw err;
  }
}

async function library(e, req) {
  const hit = await caches.match(req.url, { cacheName: CACHE }).catch(() => null);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200 && res.type === 'cors') e.waitUntil(keep(req.url, res.clone()));
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) e.respondWith(own(e, req, url));
  else if (req.method === 'GET' && req.mode === 'cors' && CDN.test(req.url)) e.respondWith(library(e, req));
});
