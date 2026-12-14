// Web Worker de la prueba de precisión: carga los dos modelos Kroko (inglés y español) y pasa el audio
// por el mismo motor que la aplicación (js/bench-core.js), sin bloquear la página. Devuelve el progreso de
// la descarga, el texto provisional y, al final, el resultado con la tasa de error y las latencias.
import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.mjs';
import { createKroko } from './kroko.js';
import { KROKO_MODELS } from './kroko-models.js';
import { fetchCached, downloadInfo } from './download.js';
import { runProfile } from './bench-core.js';

const CACHE = 'interpreter-pro-models-v1';
const FILES = { encoder: 'encoder.onnx', decoder: 'decoder.onnx', joiner: 'joiner.onnx', tokens: 'tokens.txt' };

async function loadModel(lang) {
  const cfg = KROKO_MODELS[lang];
  const label = (k) => `${lang}-${FILES[k]}`;
  for (const k of Object.keys(FILES)) self.postMessage({ type: 'progress', file: label(k), loaded: 0, total: cfg.sizes[k], status: 'initiate' });
  const get = async (k) => new Uint8Array(await fetchCached(CACHE, cfg.repo + FILES[k], cfg.sizes[k],
    (loaded, total, status) => self.postMessage({ type: 'progress', file: label(k), loaded, total, status }), 2e6));
  const files = { tokens: new TextDecoder().decode(await get('tokens')) };
  for (const k of ['decoder', 'joiner', 'encoder']) files[k] = await get(k);
  return createKroko(ort, files, { meta: cfg.meta });
}

self.onmessage = async (e) => {
  const msg = e.data;
  if (msg.type !== 'run') return;
  try {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
    const langs = msg.langs || ['en', 'es'];
    self.postMessage({ type: 'status', message: 'Descargando y preparando los modelos…' });
    const models = {};
    for (const lang of langs) models[lang] = await loadModel(lang);
    self.postMessage({ type: 'status', message: 'Midiendo…' });
    const audio = new Float32Array(msg.audio);
    let lastPost = 0;
    const result = await runProfile({
      models, audio, segments: msg.segments, langs, realtime: msg.realtime, collectAudio: !!msg.collectAudio,
      onProgress: (frac, partial) => {
        const now = performance.now();
        if (now - lastPost > 300) { lastPost = now; self.postMessage({ type: 'measuring', frac, partial: partial.slice(-400) }); }
      },
    });
    // El audio de cada frase se transfiere (no se copia) para la pasada de corrección con la tarjeta gráfica.
    const transfer = result.corr ? result.corr.map((p) => p.audio.buffer) : [];
    self.postMessage({ type: 'done', result }, transfer);
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err), download: downloadInfo(err) });
  }
};
