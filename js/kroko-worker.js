// Web Worker: un modelo Kroko en streaming (inglés o español) con ONNX Runtime Web en WebAssembly.
// La aplicación abre dos, uno por idioma, para que cada uno use su propio núcleo de la CPU.
// Recibe el audio sin cortes (bloques de 0,1 s) y devuelve las piezas de texto a medida que las reconoce.

import { ui } from './i18n.js';
import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.mjs';
import { createKroko, KrokoStream } from './kroko.js';
import { KROKO_MODELS } from './kroko-models.js';
import { fetchCached, downloadInfo } from './download.js';

const CACHE = 'interpreter-pro-models-v1';
const FILES = { encoder: 'encoder.onnx', decoder: 'decoder.onnx', joiner: 'joiner.onnx', tokens: 'tokens.txt' };

let model = null;
let stream = null;
let lang = 'en';
let busy = false;
let late = 0; // segundos de audio atrasado a partir de los que se salta a lo más reciente (0: nunca)
let fed = 0; // muestras recibidas desde el último reinicio
let skipTo = 0; // segundo hasta el que se deja pasar el audio: el procesador hace falta para el otro idioma

async function load(msg) {
  lang = msg.lang === 'es' ? 'es' : 'en';
  const cfg = KROKO_MODELS[lang];
  // Un hilo por modelo: los dos modelos trabajan a la vez en núcleos distintos, sin necesitar aislamiento de origen.
  // Con más de uno (solo con aislamiento de origen: sin SharedArrayBuffer, ONNX Runtime usa uno), ver krokoThreads en
  // kroko-models.js.
  const threads = self.crossOriginIsolated ? Math.max(1, Math.min(4, msg.threads || 1)) : 1;
  ort.env.wasm.numThreads = threads;
  ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
  const label = (k) => `${lang}-${FILES[k]}`;
  for (const k of Object.keys(FILES)) self.postMessage({ type: 'progress', file: label(k), loaded: 0, total: cfg.sizes[k], status: 'initiate' });
  // Descarga con reintentos y copia en la caché del navegador (ver download.js).
  const get = async (k) => new Uint8Array(await fetchCached(CACHE, cfg.repo + FILES[k], cfg.sizes[k], (loaded, total, status) => self.postMessage({ type: 'progress', file: label(k), loaded, total, status }), 2e6));
  const files = { tokens: new TextDecoder().decode(await get('tokens')) };
  for (const k of ['decoder', 'joiner', 'encoder']) files[k] = await get(k);
  self.postMessage({ type: 'status', message: ui('Preparando el modelo…') });
  // Con varios hilos, los auxiliares esperan dormidos en vez de girar: en un portátil de 2 núcleos, girar le quitaría
  // CPU al otro modelo.
  const sessionOptions = threads > 1 ? { extra: { session: { intra_op: { allow_spinning: '0' } } } } : {};
  model = await createKroko(ort, files, { meta: cfg.meta, sessionOptions });
  // Primera ejecución (prepara ONNX Runtime) con 1,5 s de silencio.
  stream = new KrokoStream(model);
  stream.accept(new Float32Array(24000));
  await stream.decode();
  reset();
  self.postMessage({ type: 'ready', device: 'wasm', model: `kroko-${lang}`, threads });
}

function reset() {
  const clean = stream && stream.clean;
  stream = new KrokoStream(model); fed = 0; skipTo = 0;
  if (lang === 'es') stream.remember(clean); // ver DualStream.memory
}

// Procesa los bloques completos de uno en uno y entrega el texto de cada uno al momento: si el equipo va retrasado, el
// texto sigue saliendo de forma continua en lugar de llegar todo junto al final. Entre bloque y bloque se atienden los
// mensajes que esperan (audio nuevo o un reinicio, que descarta lo atrasado).
async function pump() {
  if (busy) return;
  busy = true;
  try {
    while (stream.ready()) {
      const s = stream;
      // Solo cuenta como atraso el audio que sigue esperando después de recoger todos los mensajes.
      if (late) { let n; do { n = fed; await new Promise((r) => setTimeout(r, 0)); } while (n !== fed); }
      if (s !== stream) continue;
      let gap = skipTo > s.until ? s.skipTo(skipTo) : null;
      if (late && s.behind > late) { const g = s.skipLate(); if (g) gap = { from: gap ? gap.from : g.from, to: g.to }; }
      if (!s.ready()) { // no queda nada que escuchar por ahora
        self.postMessage({ type: 'tokens', lang, toks: [], until: s.until, gap, received: fed / 16000, ms: 0 });
        continue;
      }
      const t0 = performance.now();
      const toks = await s.decode(1);
      if (s !== stream) continue; // se reinició mientras tanto
      self.postMessage({ type: 'tokens', lang, toks, until: s.until, gap, received: fed / 16000, ms: Math.round(performance.now() - t0) });
      if (stream.ready()) await new Promise((r) => setTimeout(r, 0));
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String((err && err.message) || err), ...downloadInfo(err) });
  } finally {
    busy = false;
  }
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') await load(msg);
    else if (msg.type === 'reset') { reset(); self.postMessage({ type: 'tokens', lang, toks: [], until: 0, received: 0, ms: 0, reset: true }); }
    else if (msg.type === 'late') late = msg.seconds;
    else if (msg.type === 'memory') { if (msg.keep != null) stream.keep(msg.keep); if (msg.recall) stream.recall(); }
    else if (msg.type === 'skip') { skipTo = msg.to; pump(); }
    else if (msg.type === 'audio') { stream.accept(msg.samples); fed += msg.samples.length; pump(); }
  } catch (err) {
    self.postMessage({ type: 'error', message: String((err && err.message) || err), ...downloadInfo(err) });
  }
};
