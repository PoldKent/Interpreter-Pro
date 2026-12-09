// Banco de pruebas: transcribe cada segmento con un modelo, forzando inglés y español, y mide tiempo y puntuación.
import fs from 'fs';
import llamaTokenizer from 'llama-tokenizer-js';
const [, , engine, condsArg = 'clean,phone,mixed', backend = 'node'] = process.argv;
const ort = !engine.startsWith('moonshine') ? null : backend === 'wasm' ? (await import('onnxruntime-web')).default : (await import('onnxruntime-node')).default;
if (ort && backend === 'wasm') { ort.env.wasm.numThreads = 1; ort.env.wasm.simd = true; }
const set = JSON.parse(fs.readFileSync(process.env.SEGS || 'data/segments.json', 'utf8')).filter((s) => condsArg.split(',').includes(s.cond));
const audioOf = (s) => { const b = fs.readFileSync(`data/seg/${s.id}.f32`); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

function logSoftmaxAt(d, off, V, tok) {
  let max = -Infinity; for (let k = 0; k < V; k++) if (d[off + k] > max) max = d[off + k];
  let z = 0; for (let k = 0; k < V; k++) z += Math.exp(d[off + k] - max);
  return d[off + tok] - max - Math.log(z);
}

const results = [];
if (engine.startsWith('moonshine')) {
  const variant = engine.split(':')[1]; // en-tiny | en-base | es-base
  const so = { executionProviders: [backend === 'wasm' ? 'wasm' : 'cpu'], intraOpNumThreads: 1, interOpNumThreads: 1 };
  const dir = `models/moonshine/${variant}/quantized`;
  const enc = await ort.InferenceSession.create(backend === 'wasm' ? fs.readFileSync(`${dir}/encoder_model.onnx`) : `${dir}/encoder_model.onnx`, so);
  const dec = await ort.InferenceSession.create(backend === 'wasm' ? fs.readFileSync(`${dir}/decoder_model_merged.onnx`) : `${dir}/decoder_model_merged.onnx`, so);
  const shape = variant.includes('tiny') ? { L: 6, H: 8, D: 36 } : { L: 8, H: 8, D: 52 };
  async function gen(audio) {
    const seconds = audio.length / 16000;
    const maxNew = Math.min(200, Math.ceil(seconds * 6.5) + 10);
    const eo = await enc.run({ input_values: new ort.Tensor('float32', audio, [1, audio.length]) });
    let past = {};
    for (let i = 0; i < shape.L; i++) for (const a of ['decoder', 'encoder']) for (const b of ['key', 'value']) past[`past_key_values.${i}.${a}.${b}`] = new ort.Tensor('float32', new Float32Array(0), [0, shape.H, 1, shape.D]);
    const tokens = [1]; let ids = [1]; let lp = 0;
    for (let i = 0; i < maxNew; i++) {
      const feeds = { input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), encoder_hidden_states: eo.last_hidden_state, use_cache_branch: new ort.Tensor('bool', [i > 0], [1]), ...past };
      const out = await dec.run(feeds);
      const d = out.logits.data; const V = out.logits.dims.at(-1); const off = d.length - V;
      // repetition_penalty 1.1 como en la app (Transformers.js)
      const adj = new Float32Array(d.subarray(off, off + V));
      for (const t of new Set(tokens)) adj[t] = adj[t] < 0 ? adj[t] * 1.1 : adj[t] / 1.1;
      let next = 0; for (let k = 1; k < V; k++) if (adj[k] > adj[next]) next = k;
      lp += logSoftmaxAt(d, off, V, next);
      tokens.push(next);
      if (next === 2) break;
      ids = [next];
      const present = Object.entries(out).filter(([k]) => k.includes('present')).map(([, v]) => v);
      Object.keys(past).forEach((k, idx) => { if (!(i > 0) || k.includes('decoder')) past[k] = present[idx]; });
    }
    const n = tokens.length - 1;
    const body = tokens[tokens.length - 1] === 2 ? tokens.slice(0, -1) : tokens;
    return { text: llamaTokenizer.decode(body).trim(), score: n ? lp / n : -Infinity };
  }
  await gen(new Float32Array(16000)); // calentamiento
  for (const s of set) {
    const audio = audioOf(s);
    const t0 = performance.now(); const r = await gen(audio); const ms = performance.now() - t0;
    results.push({ id: s.id, model: engine, lang: variant.slice(0, 2), text: r.text, score: r.score, ms, seconds: audio.length / 16000 });
    process.stdout.write('.');
  }
} else {
  const size = engine.split(':')[1]; // tiny | base | small
  const T = await import('@huggingface/transformers');
  T.env.allowRemoteModels = false; T.env.localModelPath = `node_modules/sts-whisper-${size}/models/`;
  if (backend === 'wasm') T.env.backends.onnx.wasm.numThreads = 1;
  const id = `Xenova/whisper-${size}`;
  const tokenizer = await T.AutoTokenizer.from_pretrained(id);
  const processor = await T.AutoProcessor.from_pretrained(id);
  const model = await T.WhisperForConditionalGeneration.from_pretrained(id, { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, device: backend === 'wasm' ? 'wasm' : 'cpu', session_options: { intraOpNumThreads: 1, interOpNumThreads: 1 } });
  const gc = model.generation_config; const sot = gc.decoder_start_token_id; const langIds = { en: gc.lang_to_id['<|en|>'], es: gc.lang_to_id['<|es|>'] };
  async function run(audio) {
    const out = {};
    let t0 = performance.now();
    const { input_features } = await processor(audio);
    const prep = await model._prepare_encoder_decoder_kwargs_for_generation({ inputs_tensor: input_features, model_inputs: { input_features }, model_input_name: 'input_features', generation_config: gc });
    const encoder_outputs = prep.encoder_outputs;
    out.encMs = performance.now() - t0;
    t0 = performance.now();
    const lidOut = await model({ input_features, encoder_outputs, decoder_input_ids: new T.Tensor('int64', BigInt64Array.from([BigInt(sot)]), [1, 1]) });
    const V = lidOut.logits.dims.at(-1); const ld = lidOut.logits.data; const base = ld.length - V;
    out.lid = ld[base + langIds.es] > ld[base + langIds.en] ? 'es' : 'en';
    out.lidMs = performance.now() - t0;
    const seconds = audio.length / 16000;
    for (const language of ['en', 'es']) {
      t0 = performance.now();
      const ids = await model.generate({ inputs: input_features, encoder_outputs, language, task: 'transcribe', max_new_tokens: Math.min(200, Math.ceil(seconds * 7) + 10), repetition_penalty: 1.1 });
      const text = (tokenizer.batch_decode(ids, { skip_special_tokens: true })[0] || '').trim();
      const decMs = performance.now() - t0;
      t0 = performance.now();
      const seq = Array.from(ids.data, Number);
      const k = seq.indexOf(gc.no_timestamps_token_id); const from = k >= 0 ? k + 1 : 4;
      const pass = await model({ input_features, encoder_outputs, decoder_input_ids: new T.Tensor('int64', BigInt64Array.from(seq.map(BigInt)), [1, seq.length]) });
      const Vv = pass.logits.dims.at(-1); let lp = 0, n = 0;
      for (let t = from; t < seq.length; t++) { lp += logSoftmaxAt(pass.logits.data, (t - 1) * Vv, Vv, seq[t]); n++; }
      out[language] = { text, score: n ? lp / n : -Infinity, decMs, scoreMs: performance.now() - t0 };
    }
    return out;
  }
  await run(new Float32Array(16000));
  for (const s of set) {
    const audio = audioOf(s);
    const r = await run(audio);
    results.push({ id: s.id, model: engine, ...r, seconds: audio.length / 16000 });
    process.stdout.write('.');
  }
}
fs.mkdirSync('results', { recursive: true });
fs.writeFileSync(`results/${engine.replace(':', '-')}-${backend}${process.env.TAG || ''}.json`, JSON.stringify(results, null, 1));
console.log('\nlisto', engine, results.length);
