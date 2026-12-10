// Per-chunk encoder time of the Kroko streaming zipformer in onnxruntime-web (WASM SIMD), the runtime the app already uses.
import * as ort from 'onnxruntime-web';
import fs from 'fs';
const io = JSON.parse(fs.readFileSync('/tmp/wbench/kroko-io.json'));
const [, , L, threads = '1', iters = '30'] = process.argv;
ort.env.wasm.numThreads = +threads;
const s = await ort.InferenceSession.create(fs.readFileSync(io[L].path), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
const feeds = {};
for (const [name, shape, type] of io[L].inputs) {
  const n = shape.reduce((a, b) => a * b, 1);
  feeds[name] = type.includes('int64') ? new ort.Tensor('int64', new BigInt64Array(n), shape) : new ort.Tensor('float32', Float32Array.from({ length: n }, () => (Math.random() - 0.5) * 0.1), shape);
}
await s.run(feeds); await s.run(feeds);
const t = [];
for (let i = 0; i < +iters; i++) { const t0 = performance.now(); await s.run(feeds); t.push(performance.now() - t0); }
t.sort((a, b) => a - b);
const med = t[t.length >> 1];
console.log(JSON.stringify({ L, threads: +threads, chunkMs: +med.toFixed(1), rtf: +(med / 1280).toFixed(3), rssMB: Math.round(process.memoryUsage().rss / 1e6) }));
process.exit(0);
