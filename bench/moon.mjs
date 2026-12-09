// Moonshine (ONNX, CPU) con la misma decodificación que la app: voraz, repetition_penalty 1.1, puntuación = log-prob media.
import fs from 'fs';
import ort from 'onnxruntime-node';
import llamaTokenizer from 'llama-tokenizer-js';
function logSoftmaxAt(d, off, V, tok) {
  let max = -Infinity; for (let k = 0; k < V; k++) if (d[off + k] > max) max = d[off + k];
  let z = 0; for (let k = 0; k < V; k++) z += Math.exp(d[off + k] - max);
  return d[off + tok] - max - Math.log(z);
}
export async function loadMoonshine(variant) {
  const so = { executionProviders: ['cpu'], intraOpNumThreads: 1, interOpNumThreads: 1 };
  const dir = `models/moonshine/${variant}/quantized`;
  const enc = await ort.InferenceSession.create(`${dir}/encoder_model.onnx`, so);
  const dec = await ort.InferenceSession.create(`${dir}/decoder_model_merged.onnx`, so);
  const shape = variant.includes('tiny') ? { L: 6, H: 8, D: 36 } : { L: 8, H: 8, D: 52 };
  async function gen(audio, { penalty = 1.1 } = {}) {
    const seconds = audio.length / 16000;
    const maxNew = Math.min(200, Math.ceil(seconds * 6.5) + 10);
    const eo = await enc.run({ input_values: new ort.Tensor('float32', audio, [1, audio.length]) });
    let past = {};
    for (let i = 0; i < shape.L; i++) for (const a of ['decoder', 'encoder']) for (const b of ['key', 'value']) past[`past_key_values.${i}.${a}.${b}`] = new ort.Tensor('float32', new Float32Array(0), [0, shape.H, 1, shape.D]);
    const tokens = [1]; let ids = [1]; let lp = 0; const lps = [];
    for (let i = 0; i < maxNew; i++) {
      const feeds = { input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), encoder_hidden_states: eo.last_hidden_state, use_cache_branch: new ort.Tensor('bool', [i > 0], [1]), ...past };
      const out = await dec.run(feeds);
      const d = out.logits.data; const V = out.logits.dims.at(-1); const off = d.length - V;
      const adj = new Float32Array(d.subarray(off, off + V));
      for (const t of new Set(tokens)) adj[t] = adj[t] < 0 ? adj[t] * penalty : adj[t] / penalty;
      let next = 0; for (let k = 1; k < V; k++) if (adj[k] > adj[next]) next = k;
      const l = logSoftmaxAt(d, off, V, next); lp += l; lps.push(l);
      tokens.push(next);
      if (next === 2) break;
      ids = [next];
      const present = Object.entries(out).filter(([k]) => k.includes('present')).map(([, v]) => v);
      Object.keys(past).forEach((k, idx) => { if (!(i > 0) || k.includes('decoder')) past[k] = present[idx]; });
    }
    const n = tokens.length - 1;
    const body = tokens[tokens.length - 1] === 2 ? tokens.slice(0, -1) : tokens;
    return { text: llamaTokenizer.decode(body).trim(), score: n ? lp / n : -Infinity, lps, tokens: body.slice(1) };
  }
  // Búsqueda en haz (beam search): mantiene las K hipótesis más probables en vez de solo la mejor.
  async function beam(audio, { K = 3, penalty = 1.1, alpha = 1.0 } = {}) {
    const seconds = audio.length / 16000;
    const maxNew = Math.min(200, Math.ceil(seconds * 6.5) + 10);
    const eo = await enc.run({ input_values: new ort.Tensor('float32', audio, [1, audio.length]) });
    const past0 = {};
    for (let i = 0; i < shape.L; i++) for (const a of ['decoder', 'encoder']) for (const b of ['key', 'value']) past0[`past_key_values.${i}.${a}.${b}`] = new ort.Tensor('float32', new Float32Array(0), [0, shape.H, 1, shape.D]);
    let beams = [{ tokens: [1], past: past0, lp: 0 }]; const done = [];
    for (let i = 0; i < maxNew && beams.length; i++) {
      const cand = [];
      for (const bm of beams) {
        const last = bm.tokens[bm.tokens.length - 1];
        const out = await dec.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from([BigInt(last)]), [1, 1]), encoder_hidden_states: eo.last_hidden_state, use_cache_branch: new ort.Tensor('bool', [i > 0], [1]), ...bm.past });
        const d = out.logits.data; const V = out.logits.dims.at(-1); const off = d.length - V;
        const adj = new Float32Array(d.subarray(off, off + V));
        for (const t of new Set(bm.tokens)) adj[t] = adj[t] < 0 ? adj[t] * penalty : adj[t] / penalty;
        let max = -Infinity; for (let k = 0; k < V; k++) if (adj[k] > max) max = adj[k];
        let z = 0; for (let k = 0; k < V; k++) z += Math.exp(adj[k] - max); const lz = max + Math.log(z);
        const top = []; for (let k = 1; k < V; k++) { if (top.length < K || adj[k] > top[top.length - 1][1]) { top.push([k, adj[k]]); top.sort((a, b) => b[1] - a[1]); if (top.length > K) top.pop(); } }
        const present = Object.entries(out).filter(([k]) => k.includes('present')).map(([, v]) => v);
        const np = {}; Object.keys(bm.past).forEach((k, idx) => { np[k] = (!(i > 0) || k.includes('decoder')) ? present[idx] : bm.past[k]; });
        for (const [k, v] of top) cand.push({ tokens: [...bm.tokens, k], past: np, lp: bm.lp + v - lz });
      }
      cand.sort((a, b) => b.lp - a.lp);
      beams = [];
      for (const c of cand) {
        if (c.tokens[c.tokens.length - 1] === 2) done.push(c); else if (beams.length < K) beams.push(c);
        if (beams.length >= K) break;
      }
      if (done.length >= K) break;
    }
    const all = done.length ? done : beams;
    const norm = (c) => c.lp / Math.pow(c.tokens.length - 1, alpha);
    all.sort((a, b) => norm(b) - norm(a));
    const best = all[0]; const body = best.tokens[best.tokens.length - 1] === 2 ? best.tokens.slice(1, -1) : best.tokens.slice(1);
    return { text: llamaTokenizer.decode([1, ...body]).trim(), score: norm(best) };
  }
  await gen(new Float32Array(16000));
  gen.beam = beam;
  return gen;
}
