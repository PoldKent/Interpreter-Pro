// Cuántas palabras se pierden y cuánto se atrasa el texto en un equipo al que le falta procesador por momentos (otros
// programas abiertos). Los modelos son los reales y se saltan el audio atrasado como en js/kroko-worker.js, pero el tiempo
// es simulado: cada bloque cuesta unos segundos de procesador fijos (medidos en un i7-3517U) y los dos modelos se reparten
// lo que queda libre. Así el resultado no depende del equipo donde se ejecuta.
// Uso: KROKO=/ruta/modelos ORT_PATH=/ruta/node_modules node apuros.mjs llamada.wav inicio_s duración_s
//   RESTO=2    núcleos libres el resto del tiempo   HILOS=1  hilos del modelo de español (1 o 2)
//   LIBRE=0.4  núcleos libres durante cada apuro (2 en total)   CADA=30 DURA=15  segundos entre apuros y de cada uno
//   TARDE=1.3   segundos de atraso a partir de los que se salta a lo más reciente
//   AMBOS=1    sin prioridad para el idioma que se habla (con TARDE=2, como hasta la 1.22.0)   COSTE=1  multiplica el coste
import fs from 'fs';
import path from 'path';
import { Segmenter } from '../../js/audio.js';
import { createKroko, KrokoStream, DualStream } from '../../js/kroko.js';
import { KROKO_MODELS } from '../../js/kroko-models.js';

const [, , wav, from = '0', dur = '120'] = process.argv;
const env = (k, d) => Number(process.env[k] ?? d);
const FREE = env('LIBRE', 0.4), EVERY = env('CADA', 30), LAST = env('DURA', 15), SCALE = env('COSTE', 1), BOTH = env('AMBOS', 0), BASE = env('RESTO', 2), TWO = env('HILOS', 1) === 2, LATE = env('TARDE', 1.3);
const o = await import(path.join(process.env.ORT_PATH, 'onnxruntime-web/dist/ort.node.min.mjs')); const ort = o.default || o;
ort.env.wasm.numThreads = 1;
const buf = fs.readFileSync(wav); const pcm = new Int16Array(buf.buffer, buf.byteOffset + 44, (buf.length - 44) >> 1);
const audio = Float32Array.from(pcm.subarray(from * 16000, (Number(from) + Number(dur)) * 16000), (x) => x / 32768);
const LANGS = ['en', 'es'], models = {};
for (const l of LANGS) {
  const rd = (f) => new Uint8Array(fs.readFileSync(path.join(process.env.KROKO, KROKO_MODELS[l].dir, f)));
  models[l] = await createKroko(ort, { encoder: rd('encoder.onnx'), decoder: rd('decoder.onnx'), joiner: rd('joiner.onnx'), tokens: new TextDecoder().decode(rd('tokens.txt')) }, { meta: KROKO_MODELS[l].meta });
}
// Coste de un bloque (segundos de procesador) y núcleos que puede usar cada modelo.
// Con dos hilos, el de español gasta un 55 % más de procesador para tardar un 15 % menos.
const COST = { en: 0.42 * SCALE, es: (TWO ? 0.74 : 0.48) * SCALE }, MAX = { en: 1, es: TWO ? 1.6 : 1 };

async function run(limited) {
  const seg = new Segmenter({ sensitivity: 6, silenceMs: 400, minSeconds: 1.5, longPauseMs: 900, maxSeconds: 6 });
  const dual = new DualStream(); const w = {}; const lines = [], late = [], live = [], seen = new Set(); let lost = 0, eased = 0, work = 0;
  for (const l of LANGS) w[l] = { s: new KrokoStream(models[l]), left: 0, toks: null, gap: null, to: 0 };
  const start = async (l) => {
    const x = w[l];
    if (x.toks) return;
    let gap = null;
    if (limited) { gap = x.to > x.s.until ? x.s.skipTo(x.to) : null; if (gap) eased += gap.to - gap.from; else if (x.s.behind > LATE) gap = x.s.skipLate(); }
    if (gap) x.gap = x.gap ? { from: x.gap.from, to: gap.to } : gap;
    if (x.s.ready()) { x.toks = await x.s.decode(1); x.left = COST[l]; x.at = t; work += COST[l]; return; }
    if (x.gap) give(l, []);
  };
  let t = 0;
  const give = (l, toks) => {
    const x = w[l];
    if (x.gap && dual.skip(x.gap.from, x.gap.to, true, BOTH ? null : l)) lost += x.gap.to - x.gap.from;
    x.gap = null;
    dual.add(l, toks, x.s.until);
    for (const k of toks) { const key = l + k.t; if (!seen.has(key)) { seen.add(key); live.push([l, t - k.t]); } }
    for (const p of dual.ready()) { for (const q of p.parts) lines.push(`[${q.lang}] ${q.text}`); late.push(t - p.end); }
    const r = limited && !BOTH ? dual.relief(t, (t - x.at) * 1000) : null;
    if (r) w[r.lang].to = r.to;
  };
  const DT = 0.02; let sent = 0;
  const end = audio.length / 16000 + 6;
  for (let i = 0; t < end; i++) {
    t = i * DT;
    while (sent / 16000 + 0.1 <= t + 1e-9) {
      const c = new Float32Array(1600); c.set(audio.subarray(sent, sent + 1600)); sent += 1600;
      for (const ev of seg.push(c)) if (ev.type === 'end' && ev.seg.voiced >= 15) dual.endPhrase(ev.seg.id, ev.seg.end / 16000);
      for (const l of LANGS) w[l].s.accept(c);
    }
    for (const l of LANGS) await start(l);
    const busy = LANGS.filter((l) => w[l].toks);
    const free = !limited ? 2 : t % (EVERY + LAST) >= EVERY ? FREE : BASE;
    const share = busy.reduce((a, l) => a + MAX[l], 0);
    for (const l of busy) {
      w[l].left -= DT * Math.min(MAX[l], (free * MAX[l]) / share);
      if (w[l].left <= 0) { const k = w[l].toks; w[l].toks = null; give(l, k); }
    }
  }
  return { lines, late, live, lost, eased, work };
}
const words = (lines) => lines.join(' ').toLowerCase().replace(/\[(en|es)\]/g, '').match(/[\p{L}\p{N}']+/gu) || [];
// Diferencias con el texto del mismo audio sin apuros.
function diff(a, b) {
  let p = b.map((_, j) => ({ d: j + 1, del: 0, ins: j + 1, sub: 0 })); p.unshift({ d: 0, del: 0, ins: 0, sub: 0 });
  for (const x of a) {
    const q = [{ ...p[0], d: p[0].d + 1, del: p[0].del + 1 }];
    b.forEach((y, j) => {
      const s = p[j], u = p[j + 1], l = q[j], c = x === y ? 0 : 1;
      q.push(s.d + c <= u.d + 1 && s.d + c <= l.d + 1 ? { ...s, d: s.d + c, sub: s.sub + c } : u.d <= l.d ? { ...u, d: u.d + 1, del: u.del + 1 } : { ...l, d: l.d + 1, ins: l.ins + 1 });
    });
    p = q;
  }
  return p[b.length];
}
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return +(s[Math.min(s.length - 1, Math.floor(s.length * p))] || 0).toFixed(2); };
const full = await run(false), short = await run(true);
const A = words(full.lines), d = diff(A, words(short.lines));
console.log(`libre ${FREE} ${LAST}/${EVERY + LAST} s coste ${SCALE} ${BOTH ? 'antes  ' : 'después'} | palabras ${A.length}, faltan ${d.del}, sobran ${d.ins}, cambian ${d.sub} | saltado en los dos ${short.lost.toFixed(0)} s, solo en el otro idioma ${short.eased.toFixed(0)} s | en vivo p50 ${pct(short.live.map((x) => x[1]), 0.5)} p90 ${pct(short.live.map((x) => x[1]), 0.9)} s | frase final p50 ${pct(short.late, 0.5)} p90 ${pct(short.late, 0.9)} máx ${pct(short.late, 1)} s`);
if (process.env.SALIDA) fs.writeFileSync(process.env.SALIDA, short.lines.map((x) => x.slice(5)).join('\n'));
if (process.env.TEXTO) fs.writeFileSync(process.env.TEXTO, `${full.lines.join("\n")}\n=====\n${short.lines.join("\n")}\n`);
