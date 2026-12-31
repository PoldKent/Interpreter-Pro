// Web Worker: TinyASR (Telegram, Apache 2.0) en WebAssembly. Un solo modelo de 32 MB para inglés y español que oye turnos
// ya terminados, para corregir lo que escribió Kroko sin tarjeta gráfica. De momento solo lo usa la página de pruebas
// (js/tinyasr.js). El motor está en vendor/tinyasr; los modelos se descargan la primera vez y quedan en la caché.
import { ui } from './i18n.js';
import { fetchCached, downloadInfo } from './download.js';

const CACHE = 'interpreter-pro-models-v1';
const REPO = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/';
const FILES = {
  voice: { name: 'silero_vad.onnx.gz', size: 1936861, sha256: '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13' },
  model: { name: 'en-es-it-pt.tzf.gz', size: 32201841, sha256: '7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20' },
};
const BEAM = 4;

let X = null, model = 0, err = 0;
const lang = {};
const mem = () => new Uint8Array(X.memory.buffer); // la memoria puede crecer: no se guarda
const put = (bytes) => { const p = X.reserva(bytes.length); mem().set(bytes, p); return p; };
const zstr = (s) => put(new TextEncoder().encode(`${s}\0`));
const read = (p) => { const m = mem(); let e = p; while (m[e]) e++; return new TextDecoder().decode(m.slice(p, e)); };

async function get(f) {
  const url = REPO + f.name;
  const gz = await fetchCached(CACHE, url, f.size, (loaded, total, status) => self.postMessage({ type: 'progress', file: f.name, loaded, total, status }), 1e6);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', gz))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (hash !== f.sha256) { await caches.open(CACHE).then((c) => c.delete(url)).catch(() => {}); throw new Error(ui`Huella incorrecta: ${url}`); }
  return new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

async function load() {
  const code = await (await fetch(new URL('../vendor/tinyasr/tinyasr.wasm', import.meta.url))).arrayBuffer();
  if (!WebAssembly.validate(code)) throw new Error(ui('este navegador no admite el motor del corrector'));
  const voice = await get(FILES.voice), net = await get(FILES.model);
  const t = performance.now();
  X = (await WebAssembly.instantiate(code, {})).instance.exports;
  err = X.reserva(256);
  const a = put(net), b = put(voice);
  model = X.tinyasr_load(a, net.length, b, voice.length, err, 256);
  X.suelta(a, net.length); X.suelta(b, voice.length);
  if (!model) throw new Error(read(err));
  lang.en = zstr('en'); lang.es = zstr('es');
  hear(new Float32Array(16000), 'en'); // primera ejecución: el navegador compila el código rápido
  self.postMessage({ type: 'ready', ms: performance.now() - t });
}

// Texto de un audio ya terminado (Float32Array a 16 kHz).
function hear(audio, l) {
  const bytes = new Uint8Array(audio.buffer, audio.byteOffset, audio.byteLength), p = put(bytes);
  const h = X.tinyasr_file_new(model, lang[l], BEAM, err, 256);
  if (!h) { X.suelta(p, bytes.length); throw new Error(read(err)); }
  const words = [];
  X.tinyasr_file_push(h, p, audio.length);
  X.tinyasr_file_finish(h);
  for (let q; (q = X.tinyasr_file_next(h));) words.push(...JSON.parse(read(q)).map((w) => w.text));
  X.tinyasr_file_free(h);
  X.suelta(p, bytes.length);
  return words.join(' ').replace(/\s+/g, ' ').trim();
}

self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') { await load(); return; }
    const t = performance.now(), text = hear(m.audio, m.lang);
    self.postMessage({ type: 'text', id: m.id, text, ms: performance.now() - t, memory: X.memory.buffer.byteLength });
  } catch (e) {
    self.postMessage({ type: 'error', id: m.id, message: String((e && e.message) || e), ...downloadInfo(e) });
  }
};
