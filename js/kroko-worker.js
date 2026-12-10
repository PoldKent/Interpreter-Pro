// Web Worker: un modelo Kroko en streaming (inglés o español) con ONNX Runtime Web en WebAssembly.
// La aplicación abre dos, uno por idioma, para que cada uno use su propio núcleo de la CPU.
// Recibe el audio sin cortes (bloques de 0,1 s) y devuelve las piezas de texto a medida que las reconoce.

import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.mjs';
import { createKroko, KrokoStream } from './kroko.js';
import { KROKO_MODELS } from './kroko-models.js';

const CACHE = 'interpreter-pro-models-v1';
const FILES = { encoder: 'encoder.onnx', decoder: 'decoder.onnx', joiner: 'joiner.onnx', tokens: 'tokens.txt' };

let model = null;
let stream = null;
let lang = 'en';
let busy = false;
let fed = 0; // muestras recibidas desde el último reinicio

// Descarga con progreso y copia en la caché del navegador: a partir de la segunda vez funciona sin conexión.
async function fetchCached(url, name, size) {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch (e) { /* sin Cache Storage */ }
  const hit = cache && await cache.match(url);
  if (hit) {
    const buf = await hit.arrayBuffer();
    self.postMessage({ type: 'progress', file: name, loaded: buf.byteLength, total: buf.byteLength, status: 'done' });
    return buf;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo descargar ${name} (${res.status}).`);
  const total = Number(res.headers.get('content-length')) || size || 0;
  let buf = new Uint8Array(total || 1 << 20);
  const reader = res.body.getReader();
  let loaded = 0; let last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (loaded + value.byteLength > buf.length) { const bigger = new Uint8Array(Math.max(buf.length * 2, loaded + value.byteLength)); bigger.set(buf.subarray(0, loaded)); buf = bigger; }
    buf.set(value, loaded); loaded += value.byteLength;
    if (loaded - last > 2e6) { last = loaded; self.postMessage({ type: 'progress', file: name, loaded, total: Math.max(total, loaded), status: 'progress' }); }
  }
  if (loaded !== buf.length) buf = buf.slice(0, loaded);
  self.postMessage({ type: 'progress', file: name, loaded, total: loaded, status: 'done' });
  if (cache) {
    try { await cache.put(url, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } })); } catch (e) { /* sin espacio: se descargará de nuevo */ }
  }
  return buf.buffer;
}

async function load(msg) {
  lang = msg.lang === 'es' ? 'es' : 'en';
  const cfg = KROKO_MODELS[lang];
  // Un hilo por modelo: los dos modelos trabajan a la vez en núcleos distintos, sin necesitar aislamiento de origen.
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
  const label = (k) => `${lang}-${FILES[k]}`;
  for (const k of Object.keys(FILES)) self.postMessage({ type: 'progress', file: label(k), loaded: 0, total: cfg.sizes[k], status: 'initiate' });
  const get = async (k) => new Uint8Array(await fetchCached(cfg.repo + FILES[k], label(k), cfg.sizes[k]));
  const files = { tokens: new TextDecoder().decode(await get('tokens')) };
  for (const k of ['decoder', 'joiner', 'encoder']) files[k] = await get(k);
  self.postMessage({ type: 'status', message: 'Preparando el modelo…' });
  model = await createKroko(ort, files, { meta: cfg.meta });
  // Primera ejecución (prepara ONNX Runtime) con 1,5 s de silencio.
  stream = new KrokoStream(model);
  stream.accept(new Float32Array(24000));
  await stream.decode();
  reset();
  self.postMessage({ type: 'ready', device: 'wasm', model: `kroko-${lang}`, threads: 1 });
}

function reset() { stream = new KrokoStream(model); fed = 0; }

// Procesa todos los bloques completos; si llega más audio mientras tanto, se procesa en la siguiente vuelta.
async function pump() {
  if (busy) return;
  busy = true;
  try {
    while (stream.ready()) {
      const s = stream; const t0 = performance.now();
      const toks = await s.decode();
      if (s !== stream) continue; // se reinició mientras tanto
      self.postMessage({ type: 'tokens', lang, toks, until: s.until, received: fed / 16000, ms: Math.round(performance.now() - t0) });
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String((err && err.message) || err) });
  } finally {
    busy = false;
  }
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') await load(msg);
    else if (msg.type === 'reset') { reset(); self.postMessage({ type: 'tokens', lang, toks: [], until: 0, received: 0, ms: 0, reset: true }); }
    else if (msg.type === 'audio') { stream.accept(msg.samples); fed += msg.samples.length; pump(); }
  } catch (err) {
    self.postMessage({ type: 'error', message: String((err && err.message) || err) });
  }
};
