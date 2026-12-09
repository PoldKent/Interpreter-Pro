// Web Worker: reconocimiento de voz con Parakeet TDT 0.6B v3 (NVIDIA) en WebAssembly.
// Un solo modelo reconoce inglés y español (y otros idiomas europeos) sin elegir el idioma.
// En la llamada real de prueba cometió la mitad de errores que Moonshine y que Whisper small.
// Con aislamiento de origen (ver coi-sw.js) usa varios núcleos de la CPU.

import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.mjs';
import { createParakeet, transcribePhrase } from './parakeet.js';

const REPO = 'https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/main/';
const FILES = { encoder: 'encoder.int8.onnx', decoder: 'decoder.int8.onnx', joiner: 'joiner.int8.onnx', tokens: 'tokens.txt' };
const CACHE = 'interpreter-pro-models-v1';
const SIZES = { encoder: 652282294, decoder: 11845274, joiner: 6355277, tokens: 93939 };

let model = null;
let lastLang = 'en';

// Descarga con progreso y copia en la caché del navegador: a partir de la segunda vez funciona sin conexión.
async function fetchCached(name, size) {
  const url = REPO + name;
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
  // Se escribe directamente en un búfer del tamaño final, sin copias intermedias (el codificador ocupa 650 MB).
  const total = Number(res.headers.get('content-length')) || size || 0;
  let buf = new Uint8Array(total || 1 << 20);
  const reader = res.body.getReader();
  let loaded = 0; let last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (loaded + value.byteLength > buf.length) { const bigger = new Uint8Array(Math.max(buf.length * 2, loaded + value.byteLength)); bigger.set(buf.subarray(0, loaded)); buf = bigger; }
    buf.set(value, loaded); loaded += value.byteLength;
    if (loaded - last > 4e6) { last = loaded; self.postMessage({ type: 'progress', file: name, loaded, total: Math.max(total, loaded), status: 'progress' }); }
  }
  if (loaded !== buf.length) buf = buf.slice(0, loaded);
  self.postMessage({ type: 'progress', file: name, loaded, total: loaded, status: 'done' });
  if (cache) {
    try { await cache.put(url, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } })); } catch (e) { /* sin espacio: se descargará de nuevo */ }
  }
  return buf.buffer;
}

async function load({ threads }) {
  const cores = navigator.hardwareConcurrency || 2;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(threads || 4, cores)) : 1;
  // Los archivos .wasm de ONNX Runtime se descargan desde la misma dirección que el módulo.
  ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
  // El tamaño total se conoce desde el principio, para que la barra de progreso no retroceda.
  for (const [k, name] of Object.entries(FILES)) self.postMessage({ type: 'progress', file: name, loaded: 0, total: SIZES[k], status: 'initiate' });
  // Los archivos se cargan uno a uno y se sueltan enseguida, para no duplicar 650 MB en memoria.
  const get = async (k) => new Uint8Array(await fetchCached(FILES[k], SIZES[k]));
  const files = { tokens: new TextDecoder().decode(await get('tokens')) };
  for (const k of ['decoder', 'joiner', 'encoder']) files[k] = await get(k);
  self.postMessage({ type: 'status', message: 'Preparando el modelo…' });
  model = await createParakeet(ort, files);
  files.encoder = files.decoder = files.joiner = null; // ONNX Runtime ya tiene su propia copia
  await model.transcribe(new Float32Array(16000));
  self.postMessage({ type: 'ready', device: 'wasm', model: 'parakeet', threads: ort.env.wasm.numThreads });
}

async function transcribe({ kind, audio, lang }) {
  // El texto provisional no se divide por idioma: solo la frase final.
  const r = await transcribePhrase(model, audio, lastLang, { split: kind === 'final' });
  if (r.text) lastLang = r.parts ? r.parts[r.parts.length - 1].lang : r.lang;
  // Con un solo idioma elegido, lo que se diga en el otro se omite.
  if (lang === 'en' || lang === 'es') {
    if (r.parts) { const keep = r.parts.find((p) => p.lang === lang); return keep ? { text: keep.text, lang } : { text: '', lang: r.lang }; }
    if (r.lang !== lang) return { text: '', lang: r.lang };
  }
  return r;
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') {
      await load(msg);
    } else if (msg.type === 'transcribe') {
      const t0 = performance.now();
      const r = await transcribe(msg);
      self.postMessage({ type: 'result', kind: msg.kind, segment: msg.segment, text: r.text, lang: r.lang, parts: r.parts ? r.parts.map((p) => ({ text: p.text, lang: p.lang })) : undefined, ms: Math.round(performance.now() - t0), seconds: msg.audio.length / 16000 });
    }
  } catch (err) {
    self.postMessage({ type: 'error', kind: msg.kind, segment: msg.segment, message: String((err && err.message) || err) });
  }
};
