// Simulación de extremo a extremo: el audio de prueba completo pasa por el mismo Segmenter de la app
// (ajustes elegidos) y cada frase por los dos motores Moonshine con la división por idioma de js/score.js.
import fs from 'fs';
import { Segmenter } from '../js/audio.js';
import { pickBest, shouldCheckSplit, splitByLanguage } from '../js/score.js';
import { loadMoonshine } from './moon.mjs';
const PRESETS = {
  conversation: { sensitivity: 5, silenceMs: 700, minSeconds: 4, longPauseMs: 1400, maxSeconds: 15 },
  noisy: { sensitivity: 3, silenceMs: 700, minSeconds: 4, longPauseMs: 1400, maxSeconds: 12 },
  fast: { sensitivity: 6, silenceMs: 400, minSeconds: 1.5, longPauseMs: 900, maxSeconds: 6 },
};
const preset = process.argv[2] || 'fast';
const tag = process.argv[3] || preset;
const wavPath = process.env.WAV || '/mnt/project-files/benchmark/prueba-interpreter-pro.wav';
const buf = fs.readFileSync(wavPath); const pcm = new Int16Array(buf.buffer.slice(buf.byteOffset + 44));
const audio = Float32Array.from(pcm, (x) => x / 32768);
const en = await loadMoonshine('en-base'), es = await loadMoonshine('es-base');
async function both(a) {
  const e = { ...(await en(a)), lang: 'en' }, s = { ...(await es(a)), lang: 'es' };
  const best = pickBest([e, s]); return { best, other: best === e ? s : e };
}
const seg = new Segmenter(PRESETS[preset]);
const segs = [];
let pos = 0;
for (let i = 0; i < audio.length; i += 4096) {
  for (const ev of seg.push(audio.subarray(i, i + 4096))) if (ev.type === 'end') segs.push({ seg: ev.seg, end: i + 4096 });
}
const out = []; let ms = 0;
for (const { seg: s, end } of segs) {
  if (s.voiced < 15) continue;
  const TAIL = Number(process.env.TAIL || 5);
  let n = Math.max(1, s.chunks.length - Math.max(0, s.silence - TAIL));
  const a0 = new Float32Array(n * 480); for (let k = 0; k < n; k++) a0.set(s.chunks[k], k * 480);
  let a = a0;
  if (process.env.NORM) { let ss = 0; for (const v of a) ss += v * v; const g = Number(process.env.NORM) / Math.max(Math.sqrt(ss / a.length), 1e-4); a = a.map((v) => v * g); }
  const t0 = performance.now();
  const b = await both(a); let r = b.best;
  if (shouldCheckSplit(b.best, b.other, a.length)) { const parts = await splitByLanguage(a, both); if (parts) r = { ...parts[0], parts }; }
  if (!r.parts && process.env.SEL && r.score < Number(process.env.SEL)) { const m = r.lang === 'en' ? en : es; const bb = await m.beam(a, { K: Number(process.env.K || 3) }); if (bb.text) r = { ...r, text: bb.text, score: bb.score, beam: true }; }
  ms += performance.now() - t0;
  const start = end - s.length; // aproximado
  const parts = r.parts || [r];
  out.push({ t0: start / 16000, t1: end / 16000, parts: parts.map((p) => ({ text: p.text, lang: p.lang, score: p.score })), other: { text: b.other.text, score: b.other.score } });
  process.stdout.write('.');
}
fs.writeFileSync(`results/pipe-${tag}.json`, JSON.stringify({ preset, ms, seconds: audio.length / 16000, out }, null, 1));
console.log(`\n${preset}: ${out.length} frases, cálculo ${(ms / 1000).toFixed(1)} s para ${(audio.length / 16000).toFixed(0)} s`);
