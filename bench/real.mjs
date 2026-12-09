// Evalúa motores sobre un WAV real: segmenta con el Segmenter de la app y transcribe cada frase forzando EN y ES.
import fs from 'fs';
import { Segmenter } from '../js/audio.js';

const PRESETS = {
  conversation: { sensitivity: 5, silenceMs: 700, minSeconds: 4, longPauseMs: 1400, maxSeconds: 15 },
  noisy: { sensitivity: 3, silenceMs: 700, minSeconds: 4, longPauseMs: 1400, maxSeconds: 12 },
  fast: { sensitivity: 6, silenceMs: 400, minSeconds: 1.5, longPauseMs: 900, maxSeconds: 6 },
  mid: { sensitivity: 5, silenceMs: 600, minSeconds: 3, longPauseMs: 1100, maxSeconds: 12 },
  mid2: { sensitivity: 5, silenceMs: 500, minSeconds: 2.5, longPauseMs: 900, maxSeconds: 10 },
  long: { sensitivity: 6, silenceMs: 600, minSeconds: 6, longPauseMs: 1200, maxSeconds: 25 },
};
const [, , preset, engine, tag = ''] = process.argv;
const buf = fs.readFileSync(process.env.WAV || 'data/llamada.wav'); const pcm = new Int16Array(buf.buffer.slice(buf.byteOffset + 44));
let audio = Float32Array.from(pcm, (x) => x / 32768);
const seg = new Segmenter(PRESETS[preset]); const segs = [];
for (let i = 0; i < audio.length; i += 4096) for (const ev of seg.push(audio.subarray(i, i + 4096))) if (ev.type === 'end') {
  const s = ev.seg; if (s.voiced < 15) continue;
  const n = Math.max(1, s.chunks.length - Math.max(0, s.silence - 20));
  const a = new Float32Array(n * 480); for (let k = 0; k < n; k++) a.set(s.chunks[k], k * 480);
  segs.push({ t1: (i + 4096) / 16000, a });
}
if (process.env.DUMP) { fs.mkdirSync(process.env.DUMP, { recursive: true }); segs.forEach((s, i) => fs.writeFileSync(`${process.env.DUMP}/${String(i).padStart(3, '0')}.f32`, Buffer.from(s.a.buffer))); fs.writeFileSync(`${process.env.DUMP}/times.json`, JSON.stringify(segs.map((s) => [s.t1 - s.a.length / 16000, s.t1]))); process.exit(0); }
let run;
if (engine.startsWith('moonshine')) {
  const { loadMoonshine } = await import('./moon.mjs'); const en = await loadMoonshine('en-base'), es = await loadMoonshine('es-base');
  run = async (a) => ({ en: await en(a), es: await es(a), enBeam: await en.beam(a, { K: 3 }) });
} else {
  const size = engine.split(':')[1];
  const T = await import('@huggingface/transformers');
  T.env.allowRemoteModels = false; T.env.localModelPath = `node_modules/sts-whisper-${size}/models/`;
  const id = `Xenova/whisper-${size}`;
  const tokenizer = await T.AutoTokenizer.from_pretrained(id);
  const processor = await T.AutoProcessor.from_pretrained(id);
  const model = await T.WhisperForConditionalGeneration.from_pretrained(id, { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, device: 'cpu', session_options: { intraOpNumThreads: 1, interOpNumThreads: 1 } });
  const gc = model.generation_config;
  const lsm = (d, off, V, tok) => { let m = -Infinity; for (let k = 0; k < V; k++) if (d[off + k] > m) m = d[off + k]; let z = 0; for (let k = 0; k < V; k++) z += Math.exp(d[off + k] - m); return d[off + tok] - m - Math.log(z); };
  run = async (a) => {
    const { input_features } = await processor(a); const out = {};
    const { encoder_outputs } = await model._prepare_encoder_decoder_kwargs_for_generation({ inputs_tensor: input_features, model_inputs: { input_features }, model_input_name: 'input_features', generation_config: gc });
    for (const language of ['en', 'es']) {
      const ids = await model.generate({ inputs: input_features, encoder_outputs, language, task: 'transcribe', max_new_tokens: Math.min(220, Math.ceil(a.length / 16000 * 7) + 10), repetition_penalty: 1.1 });
      const text = (tokenizer.batch_decode(ids, { skip_special_tokens: true })[0] || '').trim();
      const seq = Array.from(ids.data, Number); const k = seq.indexOf(gc.no_timestamps_token_id); const from = k >= 0 ? k + 1 : 4;
      const pass = await model({ input_features, encoder_outputs, decoder_input_ids: new T.Tensor('int64', BigInt64Array.from(seq.map(BigInt)), [1, seq.length]) });
      const V = pass.logits.dims.at(-1); let lp = 0, n = 0;
      for (let t = from; t < seq.length; t++) { lp += lsm(pass.logits.data, (t - 1) * V, V, seq[t]); n++; }
      out[language] = { text, score: n ? lp / n : -99 };
    }
    return out;
  };
}
const res = []; let ms = 0;
for (const s of segs) { const t0 = performance.now(); const r = await run(s.a); ms += performance.now() - t0; res.push({ t0: s.t1 - s.a.length / 16000, t1: s.t1, ...r }); process.stdout.write('.'); }
fs.writeFileSync(`results/real-${preset}-${engine.replace(':', '-')}${tag}.json`, JSON.stringify({ ms, seconds: audio.length / 16000, res }, null, 1));
console.log(`\n${preset} ${engine}: ${segs.length} frases, ${(ms / 1000).toFixed(1)} s`);
