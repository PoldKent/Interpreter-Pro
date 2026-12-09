import fs from 'fs';
import { splitPoint, shouldCheckSplit, hasLetters } from '../js/score.js';
const seg = JSON.parse(fs.readFileSync('data/segments.json')); const seg2 = Object.fromEntries(JSON.parse(fs.readFileSync('data/segments2.json')).map((s) => [s.id, s]));
const R = (n) => Object.fromEntries(JSON.parse(fs.readFileSync(`results/${n}.json`)).map((r) => [r.id, r]));
const mb = R('moonshine-en-base-node'), ms = R('moonshine-es-base-node'), mb2 = R('moonshine-en-base-node-x'), ms2 = R('moonshine-es-base-node-x');
const audioOf = (id) => { const b = fs.readFileSync(`data/seg/${id}.f32`); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const best2 = (E, S, i) => { const en = { text: E[i].text, score: hasLetters(E[i].text) ? E[i].score : -Infinity, lang: 'en' }, es = { text: S[i].text, score: hasLetters(S[i].text) ? S[i].score : -Infinity, lang: 'es' }; return en.score >= es.score ? [en, es] : [es, en]; };
const stats = {};
for (const s of seg) {
  if (!['mixed', 'phone', 'clean'].includes(s.cond)) continue;
  const a = audioOf(s.id); const [b, o] = best2(mb, ms, s.id);
  const trig = shouldCheckSplit(b, o, a.length);
  const st = stats[s.cond] ||= { n: 0, trig: 0, same: 0, fixed: 0 };
  st.n++; st.trig += trig;
  if (s.cond === 'clean') continue;
  const p = splitPoint(a); const pa = seg2[`split-${s.id}-a`]; const pyLen = Math.round(pa.seconds * 16000);
  if (Math.abs(p - pyLen) <= 480) st.same++;
  if (trig) { const [x] = best2(mb2, ms2, `split-${s.id}-a`), [y] = best2(mb2, ms2, `split-${s.id}-b`); if (x.lang !== y.lang) st.fixed++; }
}
console.log(stats);
