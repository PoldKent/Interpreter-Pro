import fs from 'fs';
import { createParakeet, languageOf, transcribePhrase } from '../js/parakeet.js';
const D = process.env.PK_DIR || 'models/parakeet/';
const web = !!process.env.WASM;
const ort = web ? (await import('onnxruntime-web')).default : (await import('onnxruntime-node')).default;
if (web) { ort.env.wasm.numThreads = Number(process.env.THREADS || 1); ort.env.wasm.simd = true; }
const files = web ? { encoder: fs.readFileSync(D + 'encoder.int8.onnx'), decoder: fs.readFileSync(D + 'decoder.int8.onnx'), joiner: fs.readFileSync(D + 'joiner.int8.onnx') } : { encoder: D + 'encoder.int8.onnx', decoder: D + 'decoder.int8.onnx', joiner: D + 'joiner.int8.onnx' };
files.tokens = fs.readFileSync(D + 'tokens.txt', 'utf8');
let peak = 0; const iv = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 200);
const t0 = performance.now();
const pk = await createParakeet(ort, files, web ? {} : { executionProviders: ['cpu'], intraOpNumThreads: Number(process.env.THREADS || 1), interOpNumThreads: 1 });
console.log('carga', ((performance.now() - t0) / 1000).toFixed(1), 's');
const dir = process.argv[2]; const out = []; let ms = 0, secs = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.f32')).sort()) {
  const b = fs.readFileSync(dir + '/' + f); const a = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const pad = process.env.NOPAD ? a : (() => { const z = new Float32Array(4800 + a.length + 9600); z.set(a, 4800); return z; })();
  const s = performance.now(); const r = process.env.PHRASE ? await transcribePhrase(pk, a) : await pk.transcribe(pad, { blankPenalty: Number(process.env.BP || 0) }); ms += performance.now() - s; secs += a.length / 16000;
  out.push([r.text, r.score, r.lang || languageOf(r.text), r.parts ? r.parts.map((q) => [q.text, q.lang]) : null]); process.stdout.write('.');
}
clearInterval(iv);
fs.writeFileSync(process.argv[3], JSON.stringify(out));
if (process.argv[4]) { const T = JSON.parse(fs.readFileSync(dir + '/times.json', 'utf8')); fs.writeFileSync(process.argv[4], JSON.stringify({ ms, seconds: secs, out: out.map(([text, score, lang, parts], i) => ({ t0: T[i][0], t1: T[i][1], parts: parts ? parts.map(([t, l]) => ({ text: t, lang: l })) : [{ text, lang, score }] })) })); }
console.log(`\nRTF ${(ms / 1000 / secs).toFixed(3)} (${secs.toFixed(0)} s de voz)  pico RSS ${(Math.max(peak, process.memoryUsage().rss) / 1048576).toFixed(0)} MB`);
