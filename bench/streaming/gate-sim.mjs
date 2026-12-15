// Pausa de los modelos en silencios largos (js/silence-gate.js): precisión y audio ahorrado, sin tiempo real.
// Igual que la aplicación (StreamEngine en js/main.js): por cada bloque, primero la pausa decide si el bloque va a los
// modelos o se guarda, después el detector de frases, y al final la pausa decide si pausar o reanudar (al reanudar
// envía el audio guardado y descuenta del tiempo de las frases las muestras que no se enviaron).
// Uso: KROKO=/ruta/modelos ORT_PATH=/ruta/node_modules GATE=off|on|reset node gate-sim.mjs carpeta-salida llamada.wav ...
//   GATE=off: sin pausa (como hasta la v1.1.4); on: pausa y los modelos siguen con su estado al reanudar;
//   reset: al reanudar los modelos empiezan desde cero. IDLE, KEEP, WAKE: valores de la pausa. BLOCK: muestras por
//   bloque (1600 = 0,1 s; la captura a 48 kHz entrega 533).
// Escribe <llamada>.txt (una línea por parte de frase), <llamada>.json (partes con idioma, audio ahorrado, pausas).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Segmenter } from '../../js/audio.js';
import { createKroko, KrokoStream, DualStream } from '../../js/kroko.js';
import { KROKO_MODELS } from '../../js/kroko-models.js';
import { SilenceGate, GATE_IDLE, GATE_KEEP, GATE_WAKE, GATE_ALIGN } from '../../js/silence-gate.js';

const SEGMENTATION = { sensitivity: 6, silenceMs: 400, minSeconds: 1.5, longPauseMs: 900, maxSeconds: 6 };
const MIN_VOICED = 15;
const [, , out, ...wavs] = process.argv;
const MODE = process.env.GATE || 'on';
const BLOCK = Number(process.env.BLOCK || 1600);
const ort = await import(path.join(process.env.ORT_PATH, 'onnxruntime-node/dist/index.js'));
const models = {};
for (const lang of ['en', 'es']) {
  const d = path.join(process.env.KROKO, KROKO_MODELS[lang].dir);
  const rd = (f) => new Uint8Array(fs.readFileSync(path.join(d, f)));
  models[lang] = await createKroko(ort.default || ort, { encoder: rd('encoder.onnx'), decoder: rd('decoder.onnx'), joiner: rd('joiner.onnx'), tokens: fs.readFileSync(path.join(d, 'tokens.txt'), 'utf8') },
    { meta: KROKO_MODELS[lang].meta, cpu: true, sessionOptions: { intraOpNumThreads: 1, interOpNumThreads: 1 } });
}
fs.mkdirSync(out, { recursive: true });
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };

export async function simulate(audio) {
  const seg = new Segmenter(SEGMENTATION);
  let st = { en: new KrokoStream(models.en), es: new KrokoStream(models.es) };
  let offset = 0; // con GATE=reset: tiempo de los modelos en que empezó la secuencia actual
  const dual = new DualStream(['en', 'es']);
  const gate = new SilenceGate({ enabled: MODE !== 'off', idle: Number(process.env.IDLE || GATE_IDLE), keep: Number(process.env.KEEP || GATE_KEEP), wake: Number(process.env.WAKE || GATE_WAKE), align: Number(process.env.ALIGN || GATE_ALIGN), reset: MODE === 'reset' });
  const parts = []; const finalLat = []; const ms = { en: 0, es: 0 };
  let base = 0, fed = 0, real = 0;
  const feed = async (b) => {
    fed += b.length;
    for (const lang of ['en', 'es']) {
      st[lang].accept(b);
      const t0 = performance.now(); const toks = await st[lang].decode(); ms[lang] += performance.now() - t0;
      if (process.env.TOKS) for (const x of toks) console.error('   tok', lang, (x.t + offset + base / 16000).toFixed(2), JSON.stringify(x.tok));
      dual.add(lang, toks.map((x) => ({ ...x, t: +(x.t + offset).toFixed(2) })), st[lang].until + offset);
    }
  };
  const deliver = () => {
    for (const p of dual.ready()) {
      for (const x of p.parts) parts.push(x);
      if (process.env.DEBUG) console.error('  frase', p.end.toFixed(2), JSON.stringify(p.parts.map((x) => x.lang + ':' + x.text)));
      // Retraso de la frase definitiva en segundos de audio real (sin tiempo de cálculo).
      finalLat.push((real - base) / 16000 - p.end);
    }
  };
  const step = async (block) => {
    real += block.length;
    const wasPaused = gate.paused;
    const b = gate.take(block);
    if (b) await feed(b);
    for (const ev of seg.push(block)) {
      if (process.env.DEBUG && ev.type !== 'grow') console.error(ev.type, (ev.seg.start / 16000).toFixed(2), ev.type === 'end' ? `${(ev.seg.end / 16000).toFixed(2)} modelo ${((ev.seg.end - base) / 16000).toFixed(2)} voiced ${ev.seg.voiced}` : '');
      if (ev.type === 'end' && ev.seg.voiced >= MIN_VOICED) dual.endPhrase(ev.seg.id, Math.max(0, (ev.seg.end - base) / 16000));
    }
    if (process.env.DEBUG && gate.paused !== wasPaused) { console.error(gate.paused ? 'pausa' : 'sigue', (real / 16000).toFixed(2)); }
    const r = gate.update(block, { open: !!seg.seg, busy: dual.pending.length > 0, thr: seg.thr() });
    if (r) {
      if (process.env.DEBUG) console.error(`reanuda real ${(real / 16000).toFixed(2)} base+${(r.skipped / 16000).toFixed(2)} bloques ${r.blocks.length} modelo ${(fed / 16000).toFixed(2)} until ${st.en.until.toFixed(2)}/${st.es.until.toFixed(2)}`);
      base += r.skipped;
      if (r.reset) { st = { en: new KrokoStream(models.en), es: new KrokoStream(models.es) }; offset = fed / 16000; }
      for (const x of r.blocks) await feed(x);
    }
    deliver();
  };
  for (let i = 0; i < audio.length; i += BLOCK) await step(audio.subarray(i, i + BLOCK));
  const last = seg.flush();
  if (last && last.voiced > 6) { const r = gate.resume(); if (r) { base += r.skipped; for (const x of r.blocks) await feed(x); } dual.endPhrase(last.id, Math.max(0, (last.end - base) / 16000)); }
  const r = gate.resume(); if (r) { base += r.skipped; for (const x of r.blocks) await feed(x); }
  for (let k = 0; k < 20; k++) { real += 1600; await feed(new Float32Array(1600)); deliver(); }
  return { parts, ms, stats: gate.stats, finalLat: [pct(finalLat, 0.5), pct(finalLat, 0.9)], seconds: audio.length / 16000 };
}

export function readWav(file) {
  const buf = fs.readFileSync(file); const pcm = new Int16Array(buf.buffer, buf.byteOffset + 44, (buf.length - 44) >> 1);
  return Float32Array.from(pcm, (x) => x / 32768);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const wav of wavs) {
    const name = path.basename(wav, '.wav');
    const r = await simulate(readWav(wav));
    fs.writeFileSync(path.join(out, name + '.txt'), r.parts.map((x) => x.text).join('\n'));
    const saved = r.stats.skipped / r.stats.seen;
    fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify({ parts: r.parts, saved, pauses: r.stats.pauses, finalLat: r.finalLat, computeS: (r.ms.en + r.ms.es) / 1000, seconds: r.seconds }));
    console.log(name, MODE, `audio sin enviar ${(saved * 100).toFixed(1)} %`, `pausas ${r.stats.pauses}`, `final p50/p90 ${r.finalLat}`, `cálculo ${((r.ms.en + r.ms.es) / 1000).toFixed(1)} s`);
  }
}
