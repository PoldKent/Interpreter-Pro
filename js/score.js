// Puntuación de una transcripción: log-probabilidad media de cada token generado según el propio modelo.
// Se usa para comparar la versión en inglés con la versión en español de la misma frase: un motor obligado
// a transcribir un idioma que no es el que se habla produce texto poco probable (puntuación baja).

// logits: Tensor [1, T, V] obtenido con decoder_input_ids = ids; ids: números; from: primer token a puntuar.
export function meanLogProb(logits, ids, from) {
  const V = logits.dims.at(-1);
  const d = logits.data;
  let sum = 0, n = 0;
  for (let t = Math.max(1, from); t < ids.length; t++) {
    const off = (t - 1) * V;
    let max = -Infinity;
    for (let k = 0; k < V; k++) if (d[off + k] > max) max = d[off + k];
    let z = 0;
    for (let k = 0; k < V; k++) z += Math.exp(d[off + k] - max);
    sum += d[off + ids[t]] - max - Math.log(z);
    n++;
  }
  return n ? sum / n : -Infinity;
}

// Elige la versión más probable. Un texto sin letras nunca gana.
export function pickBest(cands) {
  let best = null;
  for (const c of cands) {
    if (!/[A-Za-zÀ-ÿ]/.test(c.text)) c.score = -Infinity;
    if (!best || c.score > best.score) best = c;
  }
  return best;
}

// Libera los tensores de la caché del decodificador (en GPU no se liberan solos).
export function disposeOutputs(out) {
  for (const [k, t] of Object.entries(out)) {
    if (k !== 'logits' && t && typeof t.dispose === 'function') t.dispose();
  }
}
