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

// Elige la versión más probable. Un texto sin letras ni cifras nunca gana.
export function pickBest(cands) {
  let best = null;
  for (const c of cands) {
    if (!/[0-9A-Za-zÀ-ÿ]/.test(c.text)) c.score = -Infinity;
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

// ---------- Cambio de idioma dentro de una misma frase ----------
// Si alguien dice una frase en inglés y enseguida otra en español sin pausa suficiente, ambas llegan como un
// solo bloque y cualquier motor transcribe solo uno de los dos idiomas (se pierde cerca de la mitad del texto).
// Se detecta con dos señales baratas (poco texto para la duración, o dos idiomas casi empatados); entonces
// se corta en la pausa interna más larga y se transcribe cada mitad con los dos motores. Solo se divide si
// cada mitad resulta en un idioma distinto: con un solo idioma la frase entera da más contexto y es más precisa.
const SR = 16000;
export const hasLetters = (t) => /[A-Za-zÀ-ÿ]/.test(t || '');

export function shouldCheckSplit(best, other, samples) {
  if (samples < 3 * SR || !hasLetters(best.text)) return false;
  const charsPerSecond = (best.text || '').length / (samples / SR);
  const margin = best.score - (hasLetters(other.text) ? other.score : -Infinity);
  return charsPerSecond < 11 || margin < 0.6;
}

// Punto de corte: centro de la pausa más larga entre el 20 % y el 80 % de la frase (marcos de 30 ms).
export function splitPoint(audio) {
  const f = 480, n = Math.floor(audio.length / f);
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * f; k < (i + 1) * f; k++) s += audio[k] * audio[k];
    e[i] = Math.sqrt(s / f);
  }
  const sorted = Array.from(e).sort((a, b) => a - b);
  const thr = Math.max(sorted[Math.floor(n * 0.2)] * 2.5, sorted[n - 1] * 0.03);
  let run = 0, best = 0, at = -1;
  for (let i = Math.floor(n * 0.2); i < Math.floor(n * 0.8); i++) {
    run = e[i] < thr ? run + 1 : 0;
    if (run > best) { best = run; at = i - Math.floor(run / 2); }
  }
  return best >= 4 && at > 0 ? at * f : -1; // al menos 120 ms de pausa
}

// decodeBoth(audio) -> { best, other }. Devuelve las partes si la frase cambia de idioma; si no, null.
export async function splitByLanguage(audio, decodeBoth) {
  const at = splitPoint(audio);
  if (at < SR || audio.length - at < SR) return null;
  const a = (await decodeBoth(audio.slice(0, at))).best;
  const b = (await decodeBoth(audio.slice(at))).best;
  if (a.lang === b.lang || !hasLetters(a.text) || !hasLetters(b.text)) return null;
  return [a, b];
}
