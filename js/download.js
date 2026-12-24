// Descargas de modelos resistentes a cortes de la conexión.
// Los modelos pesan cientos de MB (Whisper large-v3-turbo, unos 1,4 GB) y se descargan de huggingface.co.
// Antes, un corte breve de la red, un servidor saturado o una descarga que se quedaba parada hacían fallar la
// carga completa con «Failed to fetch» (así ocurrió en un Acer Swift 16 con Intel Arc). Ahora cada descarga se
// reintenta con esperas crecientes y, si se corta a mitad, continúa desde el último byte recibido (cabecera Range)
// en lugar de empezar de cero. Si el servidor no admite reanudar, se pide el archivo de nuevo y se descarta lo que
// ya se tenía. Funciona en la página y en los Web Workers.

import { ui } from './i18n.js';
// Esperas entre intentos seguidos sin recibir datos nuevos (en total, algo más de un minuto).
const WAITS = [1000, 2000, 4000, 8000, 15000, 30000];
// Si nunca se llegó a recibir nada (servidor inaccesible), se abandona antes: unos 15 s.
const WAITS_FIRST = 4;
const HEAD_MS = 30000; // tiempo máximo hasta que el servidor responde
const STALL_MS = 30000; // tiempo máximo sin recibir datos durante la descarga
const MAX_FAILURES = 40; // cortes en total para un mismo archivo
const RETRY_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

// Para las pruebas automáticas (simulan cortes sin esperar minutos).
export const timing = { WAITS, HEAD_MS, STALL_MS };

const fileOf = (url) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop()); } catch (e) { return String(url); } };
const hostOf = (url) => { try { return new URL(url).host; } catch (e) { return ''; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class DownloadError extends Error {
  constructor(url, reason, attempts) {
    super(ui`No se pudo descargar ${fileOf(url)} desde ${hostOf(url)}: ${reason} (${attempts} ${attempts === 1 ? ui('intento') : ui('intentos')}).`);
    this.name = 'DownloadError';
    this.file = fileOf(url);
    this.host = hostOf(url);
    this.reason = reason;
  }
}

// Último error de descarga definitivo. Chrome no transmite el error original cuando el cuerpo se lee con
// arrayBuffer(): solo dice «Failed to fetch». Así se puede seguir explicando qué archivo falló y por qué.
let lastFailure = null;

class Failure extends Error {
  constructor(reason) { super(reason); this.name = 'Failure'; this.reason = reason; }
}

function reasonOf(e) {
  if (e && e.reason) return e.reason;
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline) return ui('no hay conexión a Internet');
  if (e && e.name === 'TypeError') return ui('la conexión se interrumpió');
  return String((e && e.message) || e);
}

// Promesa que se rechaza si `p` no termina en `ms`; entonces aborta la petición.
function within(p, ms, ctrl, reason) {
  let timer;
  return Promise.race([
    p,
    new Promise((_, reject) => { timer = setTimeout(() => { ctrl.abort(); reject(new Failure(reason)); }, ms); }),
  ]).finally(() => clearTimeout(timer));
}

class Download {
  constructor(url, nativeFetch) {
    this.url = url;
    this.fetch = nativeFetch;
    this.loaded = 0; // bytes ya entregados
    this.total = 0; // tamaño según el servidor (0 si no se conoce)
    this.resumable = true; // falso si el contenido llega comprimido (los bytes no se corresponden con Range)
    this.rangeBroken = false; // el servidor o la red no aceptan peticiones con Range
    this.rangeErrors = 0; // peticiones con Range seguidas que fallaron sin respuesta
    this.received = false; // se recibió algún dato alguna vez
    this.fails = 0; // cortes en total
    this.streak = 0; // cortes seguidos sin datos nuevos
  }

  // Registra un fallo y espera antes del siguiente intento; si ya no quedan intentos, lanza DownloadError.
  async fail(e) {
    this.fails++; this.streak++;
    const limit = this.received ? WAITS.length : WAITS_FIRST;
    if (this.streak > limit || this.fails >= MAX_FAILURES) throw (lastFailure = new DownloadError(this.url, reasonOf(e), this.fails));
    await sleep(timing.WAITS[this.streak - 1]);
  }

  // Abre la conexión para seguir desde this.loaded. Devuelve { res, ctrl, skip }: skip son los bytes iniciales
  // que hay que descartar cuando el servidor envía el archivo desde el principio.
  async connect() {
    for (;;) {
      const from = this.loaded;
      // Tras 3 peticiones con Range fallidas seguidas, se prueba una completa: si esa sí funciona, el problema
      // era el Range y no la red, y ya no se vuelve a usar.
      const probe = this.rangeErrors >= 3;
      const useRange = from > 0 && this.resumable && !this.rangeBroken && !probe;
      const ctrl = new AbortController();
      try {
        const init = { signal: ctrl.signal };
        if (useRange) init.headers = { Range: `bytes=${from}-` };
        const req = this.fetch(this.url, init);
        req.catch(() => {}); // si vence el plazo, el rechazo posterior no debe quedar sin atender
        let res;
        try {
          res = await within(req, timing.HEAD_MS, ctrl, ui('el servidor no respondió'));
        } catch (e) {
          if (useRange && !(e instanceof Failure)) this.rangeErrors++;
          else if (probe) this.rangeErrors = 0; // la petición completa tampoco funciona: es la red
          throw e;
        }
        if (useRange) this.rangeErrors = 0;
        if (probe) { this.rangeBroken = true; this.rangeErrors = 0; }
        if (RETRY_STATUS.has(res.status)) { ctrl.abort(); throw new Failure(ui`el servidor respondió con el código ${res.status}`); }
        if (from === 0) {
          if (res.ok) this.total = Number(res.headers.get('content-length')) || 0;
          return { res, ctrl, skip: 0 };
        }
        if (res.status === 206 && useRange) {
          const len = Number(res.headers.get('content-length')) || 0;
          if (!len || !this.total || len === this.total - from) return { res, ctrl, skip: 0 };
          // El trozo no encaja con lo que falta: se pide el archivo entero.
          ctrl.abort(); this.rangeBroken = true; continue;
        }
        if (res.status === 200) return { res, ctrl, skip: from };
        ctrl.abort();
        if (useRange) { this.rangeBroken = true; continue; } // por ejemplo, 416: se pide el archivo entero
        throw new Failure(ui`el servidor respondió con el código ${res.status}`);
      } catch (e) {
        await this.fail(e);
      }
    }
  }

  // Cuerpo de la respuesta que se recompone solo tras cada corte.
  body(first) {
    let cur = first;
    let reader = cur.res.body.getReader();
    const drop = () => { try { cur.ctrl.abort(); } catch (e) { /* */ } cur = null; reader = null; };
    return new ReadableStream({
      pull: async (controller) => {
        for (;;) {
          if (!cur) {
            cur = await this.connect();
            if (!cur.res.body) { drop(); await this.fail(new Failure(ui('la respuesta llegó vacía'))); continue; }
            reader = cur.res.body.getReader();
          }
          let r;
          try {
            r = await within(reader.read(), timing.STALL_MS, cur.ctrl, ui('la descarga se detuvo sin recibir datos'));
          } catch (e) {
            drop(); await this.fail(e); continue;
          }
          if (r.done) {
            // Conexión cerrada antes de tiempo sin error: también se reanuda.
            if (this.total && this.loaded < this.total && this.resumable) { drop(); await this.fail(new Failure(ui('la descarga quedó incompleta'))); continue; }
            controller.close();
            return;
          }
          let chunk = r.value;
          if (cur.skip) {
            const n = Math.min(cur.skip, chunk.byteLength);
            cur.skip -= n;
            chunk = chunk.subarray(n);
            if (!chunk.byteLength) continue;
          }
          this.loaded += chunk.byteLength;
          this.received = true;
          this.streak = 0;
          // Más bytes que los anunciados: el contenido viene comprimido y no puede reanudarse con Range.
          if (this.total && this.loaded > this.total) this.resumable = false;
          controller.enqueue(chunk);
          return;
        }
      },
      cancel: () => { if (cur) drop(); },
    });
  }
}

// Como fetch(url), pero con reintentos y reanudación. Las respuestas que no son 2xx (por ejemplo, 404 de un
// archivo opcional) se devuelven tal cual. Si se agotan los intentos, lanza DownloadError.
export async function robustFetch(url, nativeFetch = globalThis.fetch.bind(globalThis)) {
  const d = new Download(String(url), nativeFetch);
  const first = await d.connect();
  if (!first.res.ok || !first.res.body) return first.res;
  return new Response(d.body(first), { status: first.res.status, statusText: first.res.statusText, headers: first.res.headers });
}

// Hace que fetch() use robustFetch para las descargas de modelos (huggingface.co), también dentro de
// bibliotecas como Transformers.js. El resto de peticiones no cambia.
export function installRobustFetch(test = (u) => /^https:\/\/([a-z0-9-]+\.)*(huggingface\.co|hf\.co)\//i.test(u)) {
  if (globalThis.fetch.robust) return;
  const native = globalThis.fetch.bind(globalThis);
  const wrapped = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : null;
    const plain = !init || (Object.keys(init).length === 0);
    if (!url || !plain || !test(url)) return native(input, init);
    return robustFetch(url, native);
  };
  wrapped.robust = true;
  globalThis.fetch = wrapped;
}

// Descarga un archivo directamente a la caché del navegador, sin guardarlo entero en memoria.
// Se usa para descargar en segundo plano los modelos que se utilizarán más adelante.
export async function downloadToCache(cacheName, url, onProgress) {
  const cache = await caches.open(cacheName);
  if (await cache.match(url)) return false;
  const res = await robustFetch(url);
  if (!res.ok) throw new DownloadError(url, ui`el servidor respondió con el código ${res.status}`, 1);
  const total = Number(res.headers.get('content-length')) || 0;
  let loaded = 0;
  const counted = res.body.pipeThrough(new TransformStream({
    transform(chunk, controller) { loaded += chunk.byteLength; if (onProgress) onProgress(loaded, total); controller.enqueue(chunk); },
  }));
  const headers = { 'content-type': res.headers.get('content-type') || 'application/octet-stream' };
  if (total) headers['content-length'] = String(total);
  await cache.put(url, new Response(counted, { headers }));
  return true;
}

// Descarga un archivo de modelo con progreso y lo guarda en la caché del navegador: a partir de la segunda vez se
// lee de la caché y funciona sin conexión. `report(loaded, total, status)` recibe el progreso. `size` es el tamaño
// esperado: una copia guardada mucho menor (una descarga cortada de una versión anterior) se descarta.
export async function fetchCached(cacheName, url, size, report, every = 4e6) {
  let cache = null;
  try { cache = await caches.open(cacheName); } catch (e) { /* sin Cache Storage */ }
  const hit = cache && await cache.match(url);
  if (hit) {
    let buf = null;
    try { buf = await hit.arrayBuffer(); } catch (e) { /* copia dañada */ }
    if (buf && !(size && buf.byteLength < size * 0.9)) {
      report(buf.byteLength, buf.byteLength, 'done');
      return buf;
    }
    try { await cache.delete(url); } catch (e) { /* */ }
  }
  const res = await robustFetch(url);
  if (!res.ok) throw new DownloadError(url, ui`el servidor respondió con el código ${res.status}`, 1);
  // Se escribe directamente en un búfer del tamaño final, sin copias intermedias (el codificador de Parakeet
  // ocupa 650 MB).
  const total = Number(res.headers.get('content-length')) || size || 0;
  let buf = new Uint8Array(total || 1 << 20);
  const reader = res.body.getReader();
  let loaded = 0; let last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (loaded + value.byteLength > buf.length) { const bigger = new Uint8Array(Math.max(buf.length * 2, loaded + value.byteLength)); bigger.set(buf.subarray(0, loaded)); buf = bigger; }
    buf.set(value, loaded); loaded += value.byteLength;
    if (loaded - last > every) { last = loaded; report(loaded, Math.max(total, loaded), 'progress'); }
  }
  if (size && loaded < size * 0.9) throw new DownloadError(url, ui('la descarga quedó incompleta'), 1);
  if (loaded !== buf.length) buf = buf.slice(0, loaded);
  report(loaded, loaded, 'done');
  if (cache) {
    try { await cache.put(url, new Response(buf, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(loaded) } })); } catch (e) { /* sin espacio: se descargará de nuevo */ }
  }
  return buf.buffer;
}

// Datos de un error de descarga para enviarlos del Web Worker a la página (los errores no se transfieren con su
// clase). Vacío si el error no es de descarga.
export function downloadInfo(err) {
  let d = err && err.name === 'DownloadError' ? err : null;
  if (!d && lastFailure && /failed to fetch|network ?error|load failed/i.test(String((err && err.message) || err))) d = lastFailure;
  if (!d) return {};
  return { download: true, file: d.file, host: d.host, reason: d.reason };
}
