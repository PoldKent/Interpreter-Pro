// Speed of Kroko streaming zipformer in the sherpa-onnx WebAssembly build (single thread), fed in 100 ms steps like live audio.
const sherpa = require('/tmp/wasm/node_modules/sherpa-onnx');
const fs = require('fs');
const [, , dir, wav, secs] = process.argv;
const rec = sherpa.createOnlineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: { transducer: { encoder: `${dir}/encoder.onnx`, decoder: `${dir}/decoder.onnx`, joiner: `${dir}/joiner.onnx` }, paraformer: { encoder: '', decoder: '' }, zipformer2Ctc: { model: '' }, nemoCtc: { model: '' }, toneCtc: { model: '' }, tokens: `${dir}/tokens.txt`, numThreads: 1, provider: 'cpu', debug: 0, modelType: '', modelingUnit: 'cjkchar', bpeVocab: '' },
  decodingMethod: 'greedy_search', maxActivePaths: 4, enableEndpoint: 1, rule1MinTrailingSilence: 2.4, rule2MinTrailingSilence: 0.8, rule3MinUtteranceLength: 20, hotwordsFile: '', hotwordsScore: 1.5, ctcFstDecoderConfig: { graph: '', maxActive: 3000 }, ruleFsts: '', ruleFars: '',
});
const buf = fs.readFileSync(wav); const pcm = new Int16Array(buf.buffer, buf.byteOffset + 44, (buf.length - 44) >> 1);
const n = Math.min(pcm.length, (+secs || 1e9) * 16000); const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = pcm[i] / 32768;
const s = rec.createStream(); let ms = 0, chunks = [], text = '';
for (let i = 0; i < n; i += 1600) {
  s.acceptWaveform(16000, a.subarray(i, i + 1600));
  const t0 = performance.now(); let k = 0;
  while (rec.isReady(s)) { rec.decode(s); k++; }
  const dt = performance.now() - t0; ms += dt; if (k) chunks.push(dt);
  if (rec.isEndpoint(s)) { text += rec.getResult(s).text + '\n'; rec.reset(s); }
}
chunks.sort((x, y) => x - y);
console.log(JSON.stringify({ dir: dir.split('/').pop(), rtf: +(ms / (n / 16000) / 1000).toFixed(3), chunkMsP50: +chunks[chunks.length >> 1].toFixed(0), chunkMsMax: +chunks[chunks.length - 1].toFixed(0), rssMB: Math.round(process.memoryUsage().rss / 1e6) }));
console.log(text.slice(0, 200));
