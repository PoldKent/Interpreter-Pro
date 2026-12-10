// Simula la aplicación con el motor Kroko (inglés + español en streaming) sobre un WAV: el mismo detector de
// frases (Segmenter), el mismo código de js/kroko.js y la misma elección de idioma por frase.
// Uso: KROKO=/ruta/modelos node stream.mjs salida.json llamada1.wav [llamada2.wav ...]
//   KROKO: carpeta con sherpa-onnx-streaming-zipformer-{en,es}-kroko-2025-08-06/
//   ORT=web usa onnxruntime-web (WebAssembly, como el navegador); por defecto onnxruntime-node.
//   SHORT=1 cierra también las frases con muy poca voz (por defecto se unen a la frase siguiente).
//   LANGS=en o LANGS=es: solo ese modelo, como con el idioma fijado en Ajustes.
import fs from 'fs';
import path from 'path';
import { Segmenter } from '../js/audio.js';
import { createKroko, KrokoStream, DualStream } from '../js/kroko.js';
import { KROKO_MODELS } from '../js/kroko-models.js';

const SEGMENTATION = { sensitivity: 6, silenceMs: 400, minSeconds: 1.5, longPauseMs: 900, maxSeconds: 6 };
const MIN_VOICED = 15;
const [, , outFile, ...wavs] = process.argv;
const ORTMOD = process.env.ORT === 'web' ? 'onnxruntime-web' : 'onnxruntime-node';
const ort = await import(process.env.ORT_PATH ? path.join(process.env.ORT_PATH, ORTMOD, process.env.ORT === 'web' ? 'dist/ort.node.min.mjs' : 'dist/index.js') : ORTMOD);
if (process.env.ORT === 'web') ort.env.wasm.numThreads = 1;
const LANGS = (process.env.LANGS || 'en,es').split(',');
const models = {};
for (const lang of LANGS) {
  const d = path.join(process.env.KROKO, KROKO_MODELS[lang].dir);
  const rd = (f) => new Uint8Array(fs.readFileSync(path.join(d, f)));
  models[lang] = await createKroko(ort.default || ort, { encoder: rd('encoder.onnx'), decoder: rd('decoder.onnx'), joiner: rd('joiner.onnx'), tokens: fs.readFileSync(path.join(d, 'tokens.txt'), 'utf8') }, { meta: KROKO_MODELS[lang].meta, cpu: process.env.ORT !== 'web' });
}
const res = {};
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };
for (const wav of wavs) {
  const buf = fs.readFileSync(wav); const pcm = new Int16Array(buf.buffer, buf.byteOffset + 44, (buf.length - 44) >> 1);
  const audio = Float32Array.from(pcm, (x) => x / 32768);
  const seg = new Segmenter(SEGMENTATION); const st = Object.fromEntries(LANGS.map((l) => [l, new KrokoStream(models[l])]));
  const dual = new DualStream(LANGS); const lines = []; const finalLat = []; const liveLat = []; const ms = { en: 0, es: 0 };
  const seen = new Set();
  let fed = 0;
  const step = async (chunk) => {
    fed += chunk.length;
    for (const ev of seg.push(chunk)) if (ev.type === 'end' && (ev.seg.voiced >= MIN_VOICED || process.env.SHORT)) dual.endPhrase(ev.seg.id, ev.seg.end / 16000);
    for (const lang of LANGS) {
      st[lang].accept(chunk);
      const t0 = performance.now(); const toks = await st[lang].decode(); ms[lang] += performance.now() - t0;
      dual.add(lang, toks, st[lang].until);
    }
    const t = fed / 16000;
    for (const p of dual.ready()) { if (p.text) lines.push(p.text); finalLat.push(t - p.end); }
    const live = dual.live();
    if (live.text) for (const x of dual.toks[live.lang]) { const k = live.lang + x.t; if (!seen.has(k)) { seen.add(k); liveLat.push(t - x.t); } }
  };
  for (let i = 0; i < audio.length; i += 1600) await step(audio.subarray(i, i + 1600));
  const last = seg.flush(); if (last && last.voiced > 6) dual.endPhrase(last.id, last.end / 16000);
  for (let k = 0; k < 20; k++) await step(new Float32Array(1600));
  const name = path.basename(wav, '.wav'); const secs = audio.length / 16000;
  res[name] = { text: lines.join('\n'), compute: (ms.en + ms.es) / 1000, speech: secs, rtf: { en: +(ms.en / 1000 / secs).toFixed(3), es: +(ms.es / 1000 / secs).toFixed(3) }, liveLat: [pct(liveLat, 0.5), pct(liveLat, 0.9)], finalLat: [pct(finalLat, 0.5), pct(finalLat, 0.9)] };
  console.log(name, JSON.stringify({ rtf: res[name].rtf, live: res[name].liveLat, final: res[name].finalLat, phrases: lines.length }));
}
fs.writeFileSync(outFile, JSON.stringify(res, null, 1));
