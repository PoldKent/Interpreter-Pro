// Service worker de aislamiento de origen (cross-origin isolation).
// GitHub Pages no permite añadir cabeceras HTTP; este service worker añade a las respuestas de la propia
// página las cabeceras COOP y COEP. Con ellas el navegador habilita SharedArrayBuffer y el motor de
// reconocimiento puede usar varios núcleos de la CPU. No modifica ni guarda ningún otro contenido.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  if (new URL(req.url).origin !== self.location.origin) return;
  // Los archivos de la propia aplicación se comprueban siempre con el servidor (respuesta 304 si no cambiaron), para
  // que una versión nueva se use al momento y no la copia guardada; los modelos (otro origen) no pasan por aquí.
  const fresh = req.mode === 'navigate' ? req : new Request(req, { cache: 'no-cache' });
  e.respondWith(fetch(fresh).then((res) => {
    if (!res || res.status === 0 || res.type === 'opaque') return res;
    const headers = new Headers(res.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }));
});
