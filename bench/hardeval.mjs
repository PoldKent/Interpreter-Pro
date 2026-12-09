// Evalúa variantes de audio difícil: node hardeval.mjs <carpeta> <etiqueta> [ids.json] [penalty]
import fs from 'fs';
import { pickBest } from '../js/score.js';
import { loadMoonshine } from './moon.mjs';
const [, , dir, tag, idsFile = '/tmp/hard-ids.json'] = process.argv;
const ids = JSON.parse(fs.readFileSync(idsFile));
const en = await loadMoonshine('en-base'), es = await loadMoonshine('es-base');
const out = []; let ms = 0, sec = 0;
for (const id of ids) {
  const b = fs.readFileSync(`${dir}/${id}.f32`); const a = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  if (process.env.NORM) { let ss = 0; for (const v of a) ss += v * v; const rms = Math.sqrt(ss / a.length); const g = Number(process.env.NORM) / Math.max(rms, 1e-4); for (let i = 0; i < a.length; i++) a[i] *= g; }
  const opt = { penalty: Number(process.env.PEN || 1.1) };
  const t0 = performance.now();
  const B = Number(process.env.BEAM || 0);
  const e = { ...(await (B ? en.beam(a, { K: B }) : en(a, opt))), lang: 'en' }, s = { ...(await (B ? es.beam(a, { K: B }) : es(a, opt))), lang: 'es' };
  let best = pickBest([e, s]);
  if (process.env.SEL && best.score < Number(process.env.SEL)) { const m = best.lang === 'en' ? en : es; best = { ...(await m.beam(a, { K: 3 })), lang: best.lang, beam: true }; }
  ms += performance.now() - t0; sec += a.length / 16000;
  out.push({ id, text: best.text, lang: best.lang, score: best.score });
}
fs.writeFileSync(`results/hard-${tag}.json`, JSON.stringify(out, null, 1));
console.log(tag, 'RTF', (ms / 1000 / sec).toFixed(3));
