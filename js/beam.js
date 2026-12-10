// Búsqueda en haz (beam search) para modelos codificador-decodificador de Transformers.js (Moonshine).
// Transformers.js 3 solo decodifica de forma voraz (elige siempre la palabra más probable). Aquí se mantienen
// las K hipótesis más probables, lo que corrige palabras cuando el audio es dudoso (por ejemplo, con voces de
// fondo). Cuesta unas K veces más, por eso la aplicación lo usa solo en frases con baja confianza.
//
// model: modelo de Transformers.js; inputs: entradas del procesador; inputName: 'input_values' (Moonshine);
// Tensor: clase Tensor de Transformers.js. Solo para WebAssembly/CPU: en GPU las cachés compartidas entre
// hipótesis no se liberan.

export async function beamSearch(model, inputs, inputName, Tensor, { K = 3, penalty = 1.1, maxNew = 200, alpha = 1 } = {}) {
  const gc = model.generation_config;
  const start = gc.decoder_start_token_id;
  const eos = Array.isArray(gc.eos_token_id) ? gc.eos_token_id[0] : gc.eos_token_id;
  // Si el codificador ya se ejecutó (inputs.encoder_outputs), se reutiliza.
  const prep = inputs.encoder_outputs ? inputs : await model._prepare_encoder_decoder_kwargs_for_generation({
    inputs_tensor: inputs[inputName],
    model_inputs: { ...inputs },
    model_input_name: inputName,
    generation_config: gc,
  });
  const encoder_outputs = prep.encoder_outputs;

  let beams = [{ tokens: [start], pkv: null, lp: 0 }];
  const done = [];
  for (let step = 0; step < maxNew && beams.length; step++) {
    const cand = [];
    for (const bm of beams) {
      const last = bm.tokens[bm.tokens.length - 1];
      const out = await model({
        ...inputs,
        encoder_outputs,
        decoder_input_ids: new Tensor('int64', BigInt64Array.from([BigInt(last)]), [1, 1]),
        past_key_values: bm.pkv,
      });
      const pkv = nextPkv(out, bm.pkv);
      const V = out.logits.dims.at(-1);
      const d = out.logits.data;
      const off = d.length - V;
      const adj = new Float32Array(d.subarray(off, off + V));
      // Igual que repetition_penalty de Transformers.js.
      for (const t of new Set(bm.tokens)) adj[t] = adj[t] < 0 ? adj[t] * penalty : adj[t] / penalty;
      let max = -Infinity;
      for (let k = 0; k < V; k++) if (adj[k] > max) max = adj[k];
      let z = 0;
      for (let k = 0; k < V; k++) z += Math.exp(adj[k] - max);
      const lz = max + Math.log(z);
      const top = [];
      for (let k = 0; k < V; k++) {
        if (k === start) continue;
        if (top.length < K || adj[k] > top[top.length - 1][1]) {
          top.push([k, adj[k]]);
          top.sort((a, b) => b[1] - a[1]);
          if (top.length > K) top.pop();
        }
      }
      for (const [k, v] of top) cand.push({ tokens: [...bm.tokens, k], pkv, lp: bm.lp + v - lz });
    }
    cand.sort((a, b) => b.lp - a.lp);
    beams = [];
    for (const c of cand) {
      if (c.tokens[c.tokens.length - 1] === eos) done.push(c);
      else if (beams.length < K) beams.push(c);
      if (beams.length >= K) break;
    }
    if (done.length >= K) break;
  }
  const all = done.length ? done : beams;
  // Puntuación normalizada por longitud: comparable con la log-probabilidad media de la decodificación voraz.
  const norm = (c) => c.lp / Math.pow(Math.max(1, c.tokens.length - 1), alpha);
  all.sort((a, b) => norm(b) - norm(a));
  const best = all[0];
  const ids = best.tokens.slice(1).filter((t) => t !== eos);
  return { ids, score: norm(best) };
}

// Cachés para el paso siguiente: las del codificador no cambian después del primer paso.
function nextPkv(out, prev) {
  const pkv = Object.create(null);
  for (const name in out) {
    if (!name.startsWith('present')) continue;
    const key = name.replace('present', 'past_key_values');
    pkv[key] = name.includes('encoder') && prev ? prev[key] : out[name];
  }
  return pkv;
}
