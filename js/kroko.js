// Reconocimiento en streaming con los modelos Kroko (Banafo, licencia CC-BY-SA 4.0): un modelo de inglés y otro
// de español (Zipformer transducer en streaming, exportación de sherpa-onnx) escuchan a la vez y sin cortes.
// Cada modelo procesa el audio en bloques de 1,28 s, así que el texto aparece mientras se habla.
// Al cerrarse cada frase se elige el idioma con las palabras que cada modelo escribió en ese tramo.
// Este archivo no depende del navegador: el mismo código se usa en el banco de pruebas (bench/) con Node.js.

import { DICT_WORDS, isDictating } from './dictation-words.js';
import { langEvidence, labelFor } from './text-lang.js';

const SR = 16000;
const FRAME_LEN = 400, FRAME_SHIFT = 160, N_FFT = 512, N_MELS = 80;
const PREEMPH = 0.97, LOW_FREQ = 20, HIGH_FREQ = SR / 2 - 400;
const FLT_EPS = 1.1920928955078125e-7;
const OUT_SHIFT = 0.04; // segundos por salida del codificador (10 ms x submuestreo 4)

// ---------- Características: banco de filtros mel de Kaldi (kaldi-native-fbank, igual que sherpa-onnx) ----------
const melScale = (f) => 1127 * Math.log(1 + f / 700);
const MEL = (() => {
  const bins = N_FFT / 2, width = SR / N_FFT;
  const lo = melScale(LOW_FREQ), hi = melScale(HIGH_FREQ), delta = (hi - lo) / (N_MELS + 1);
  const rows = [];
  for (let m = 0; m < N_MELS; m++) {
    const left = lo + m * delta, center = lo + (m + 1) * delta, right = lo + (m + 2) * delta;
    const w = []; let first = -1;
    for (let k = 0; k < bins; k++) {
      const mel = melScale(width * k);
      if (mel > left && mel < right) {
        if (first < 0) first = k;
        w.push(mel <= center ? (mel - left) / (center - left) : (right - mel) / (right - center));
      } else if (first >= 0) break;
    }
    rows.push({ first, w: Float64Array.from(w) });
  }
  return rows;
})();
const POVEY = Float64Array.from({ length: FRAME_LEN }, (_, i) => Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME_LEN - 1)), 0.85));
const REV = (() => { const r = new Uint16Array(N_FFT); for (let i = 0, j = 0; i < N_FFT; i++) { r[i] = j; let b = N_FFT >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b; } return r; })();
const COS = Float64Array.from({ length: N_FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N_FFT));
const SIN = Float64Array.from({ length: N_FFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N_FFT));
const re = new Float64Array(N_FFT), im = new Float64Array(N_FFT), frame = new Float64Array(FRAME_LEN), pow = new Float64Array(N_FFT / 2 + 1);

function fbankFrame(get, start, out) {
  let mean = 0;
  for (let i = 0; i < FRAME_LEN; i++) { frame[i] = get(start + i); mean += frame[i]; }
  mean /= FRAME_LEN;
  for (let i = 0; i < FRAME_LEN; i++) frame[i] -= mean;
  for (let i = FRAME_LEN - 1; i > 0; i--) frame[i] -= PREEMPH * frame[i - 1];
  frame[0] -= PREEMPH * frame[0];
  for (let i = 0; i < N_FFT; i++) { re[REV[i]] = i < FRAME_LEN ? frame[i] * POVEY[i] : 0; im[i] = 0; }
  for (let size = 2; size <= N_FFT; size <<= 1) {
    const half = size >> 1, step = N_FFT / size;
    for (let i = 0; i < N_FFT; i += size) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j, b = a + half;
        const tr = re[b] * COS[k] - im[b] * SIN[k], ti = re[b] * SIN[k] + im[b] * COS[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
  for (let k = 0; k <= N_FFT / 2; k++) pow[k] = re[k] * re[k] + im[k] * im[k];
  for (let m = 0; m < N_MELS; m++) {
    const { first, w } = MEL[m]; let e = 0;
    for (let k = 0; k < w.length; k++) e += w[k] * pow[first + k];
    out[m] = Math.log(Math.max(e, FLT_EPS));
  }
}

// Calcula los cuadros de 25 ms cada 10 ms a medida que llega el audio (snip_edges = false: el primer cuadro
// empieza 120 muestras antes del inicio y se completa reflejando el audio).
class OnlineFbank {
  constructor() { this.buf = new Float32Array(SR * 4); this.len = 0; this.off = 0; this.head = null; this.next = 0; }
  accept(samples) {
    if (this.len + samples.length > this.buf.length) {
      const keep = this.buf.subarray(0, this.len);
      const bigger = new Float32Array(Math.max(this.buf.length * 2, this.len + samples.length));
      bigger.set(keep); this.buf = bigger;
    }
    this.buf.set(samples, this.len); this.len += samples.length;
    if (!this.head && this.off + this.len >= FRAME_LEN) this.head = this.buf.slice(0, FRAME_LEN); // para el reflejo del cuadro 0
  }
  // Devuelve los cuadros nuevos (Float32Array de 80 valores cada uno).
  frames() {
    const out = [];
    const total = this.off + this.len;
    for (;;) {
      const start = this.next * FRAME_SHIFT + FRAME_SHIFT / 2 - FRAME_LEN / 2;
      if (start + FRAME_LEN > total || (start < 0 && !this.head)) break; // el cuadro 0 espera a tener 400 muestras
      const f = new Float32Array(N_MELS);
      if (start < 0) fbankFrame((s) => this.head[s < 0 ? -s - 1 : s], start, f);
      else { const base = start - this.off; fbankFrame((s) => this.buf[base + s - start], start, f); }
      out.push(f); this.next++;
    }
    // Se descarta el audio que ya no necesita ningún cuadro.
    const keepFrom = this.next * FRAME_SHIFT + FRAME_SHIFT / 2 - FRAME_LEN / 2;
    const drop = Math.max(0, keepFrom - this.off);
    if (drop > SR) { this.buf.copyWithin(0, drop, this.len); this.len -= drop; this.off += drop; }
    return out;
  }
}

// ---------- Modelo ----------
// files: { encoder, decoder, joiner: Uint8Array, tokens: string }.
export async function createKroko(ort, files, opts = {}) {
  const so = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', ...(opts.sessionOptions || {}) };
  if (opts.cpu) so.executionProviders = ['cpu'];
  const encoder = await ort.InferenceSession.create(files.encoder, so);
  const decoder = await ort.InferenceSession.create(files.decoder, so);
  const joiner = await ort.InferenceSession.create(files.joiner, so);
  const syms = [];
  for (const line of files.tokens.split('\n')) {
    const k = line.lastIndexOf(' ');
    if (k > 0) syms[Number(line.slice(k + 1))] = line.slice(0, k).replace(/▁/g, ' ');
  }
  const unk = syms.indexOf('<unk>');
  // meta: metadatos del codificador (ONNX Runtime Web no los expone; ver KROKO_MODELS en kroko-worker.js).
  const { meta } = opts;
  return {
    ort, encoder, decoder, joiner, syms, unk, decCache: new Map(), lang: opts.lang || meta.lang,
    T: Number(meta.T), shift: Number(meta.decode_chunk_len), // bloque de 141 cuadros (1,28 s + margen), avance 128
    inputs: encoder.inputNames, outputs: encoder.outputNames, stateShapes: stateShapes(meta),
  };
}

// Búsqueda para datos dictados: hipótesis a la vez, ventaja por letra y margen de los candidatos.
// Ajustado y comprobado con bench/dictado.
export const DICT_BEAM = { size: 4, bonus: 0.5, range: 8, oh: 5 };
const DICT_HOLD = 4; // segundos que dura el modo de dictado después de la última señal
const DICT_TAIL = 40; // letras del final del texto en las que se busca la señal

// Estado inicial del codificador (todo ceros), con lote de 1.
function initStates(model) {
  const out = {};
  for (const [name, shape, type] of model.stateShapes) {
    const n = shape.reduce((a, b) => a * b, 1);
    out[name] = type === 'int64' ? new model.ort.Tensor('int64', new BigInt64Array(n), shape) : new model.ort.Tensor('float32', new Float32Array(n), shape);
  }
  return out;
}

// Una secuencia de audio continua para un modelo. accept() recibe audio a 16 kHz; decode() procesa los bloques
// completos y devuelve las piezas nuevas: { tok, t (segundos desde el inicio), lp (log-probabilidad) }.
export class KrokoStream {
  constructor(model) {
    this.m = model; this.fb = new OnlineFbank(); this.feats = []; this.base = 0; // índice del primer cuadro guardado
    this.processed = 0; this.states = initStates(model); this.ctx = [-1, 0]; this.offset = 0;
    this.tail = ''; this.word = null; this.dictUntil = -1; // dictado de correos, teléfonos y direcciones
    this.past = null; this.clean = null; this.back = null; // ver remember()
  }
  // Memoria del idioma (v1.25.4). Después de oír un rato inglés, el modelo de español sigue «en inglés» y falla en las
  // primeras palabras del turno en español («Si usted sigue…» salía como «She's get to…»). keep() guarda cómo estaba el
  // modelo al terminar una frase en su idioma y recall() se lo devuelve antes del bloque siguiente. No cuesta cálculo.
  // DualStream.memory decide cuándo. at: segundo hasta el que se había oído inglés. Si falta procesador, la orden llega
  // tarde y este modelo ya va por el turno en español: con RECALL_LATE s o más de más, devolverle la memoria estropea lo
  // que está oyendo («Sí, a veces siento…» salía como «siento un mormillo casi no baja») y se ignora.
  remember(clean = null) { this.past = []; this.clean = clean; }
  keep(at) { const p = this.past && this.past.filter((x) => x.until <= at).pop(); if (p) this.clean = p.states; }
  recall(at = Infinity) { this.back = this.clean ? at : null; }
  accept(samples) { this.fb.accept(samples); for (const f of this.fb.frames()) this.feats.push(f); }
  // Segundos de audio cuyo texto ya es definitivo.
  get until() { return this.processed * 0.01; }
  ready() { return this.processed + this.m.T < this.base + this.feats.length; }
  // Segundos de audio que esperan, sin contar el bloque que toca ahora.
  get behind() { return (this.base + this.feats.length - this.processed - this.m.T) * 0.01; }
  // Descarta los bloques atrasados y sigue desde el más reciente, con una secuencia nueva (los mismos bordes de bloque
  // y el mismo reloj). Devuelve el tramo que no se escuchó: { from, to } en segundos.
  skipLate() { return this.drop(Math.floor((this.behind * 100) / this.m.shift)); }
  drop(n) {
    if (n < 1) return null;
    const from = this.until;
    this.processed += n * this.m.shift;
    this.feats.splice(0, this.processed - this.base); this.base = this.processed;
    this.offset = Math.round((this.processed * 0.01) / OUT_SHIFT);
    this.states = initStates(this.m); this.ctx = [-1, 0]; this.tail = ''; this.word = null; this.dictUntil = -1;
    return { from, to: this.until };
  }
  // Salida del decodificador para los dos últimos símbolos (se guardan las ya calculadas: es la misma siempre).
  async decoderFor(ctx) {
    const key = ctx[0] * 65536 + ctx[1];
    let out = this.m.decCache.get(key);
    if (!out) {
      const { ort } = this.m;
      const y = new ort.Tensor('int64', BigInt64Array.from(ctx.map(BigInt)), [1, 2]);
      const r = await this.m.decoder.run({ [this.m.decoder.inputNames[0]]: y });
      out = r[this.m.decoder.outputNames[0]];
      if (this.m.decCache.size > 2000) this.m.decCache.clear();
      this.m.decCache.set(key, out);
    }
    return out;
  }
  async joinerFor(frame, dim, ctx) {
    const { ort, joiner } = this.m;
    const e = new ort.Tensor('float32', frame, [1, dim]);
    const r = await joiner.run({ [joiner.inputNames[0]]: e, [joiner.inputNames[1]]: await this.decoderFor(ctx) });
    return r[joiner.outputNames[0]].data;
  }
  // maxChunks: bloques que se procesan como máximo en esta llamada (por defecto, todos los disponibles).
  async decode(maxChunks = Infinity) {
    const { ort, T, shift } = this.m;
    const toks = [];
    for (let n = 0; n < maxChunks && this.ready(); n++) {
      if (this.back != null) { if (this.until - this.back < RECALL_LATE) this.states = { ...this.clean }; this.back = null; }
      const x = new Float32Array(T * N_MELS);
      const from = this.processed - this.base;
      for (let i = 0; i < T; i++) x.set(this.feats[from + i], i * N_MELS);
      this.processed += shift;
      const feeds = { [this.m.inputs[0]]: new ort.Tensor('float32', x, [1, T, N_MELS]), ...this.states };
      const r = await this.m.encoder.run(feeds);
      const enc = r[this.m.outputs[0]];
      for (let i = 1; i < this.m.outputs.length; i++) this.states[this.m.inputs[i]] = r[this.m.outputs[i]];
      if (this.past) { this.past.push({ until: this.until, states: { ...this.states } }); if (this.past.length > 8) this.past.shift(); }
      // Se descartan los cuadros que ya no se usarán.
      const drop = this.processed - this.base;
      if (drop > 0) { this.feats.splice(0, drop); this.base = this.processed; }
      const frames = enc.dims[1], dim = enc.dims[2];
      const got = await this.search(enc.data, frames, dim);
      toks.push(...got);
      this.offset += frames;
    }
    return toks;
  }
  // Texto de un bloque. Lo normal es quedarse en cada instante con el símbolo más probable. Si se está dictando un
  // correo, un teléfono o una dirección (ver js/dictation-words.js), el bloque se busca de nuevo con varias
  // hipótesis a la vez y con ventaja para las palabras del dictado.
  async search(data, frames, dim) {
    const ctx0 = this.ctx;
    let toks = await this.greedy(data, frames, dim);
    const now = this.offset * OUT_SHIFT;
    const tail = (this.tail + toks.map((x) => x.tok).join('')).slice(-90);
    if (isDictating(tail.slice(-DICT_TAIL), this.m.lang)) this.dictUntil = now + DICT_HOLD;
    if (this.m.lang && now < this.dictUntil) {
      this.ctx = ctx0;
      toks = await this.beam(data, frames, dim);
    } else this.word = null;
    this.tail = (this.tail + toks.map((x) => x.tok).join('')).slice(-90);
    return toks;
  }
  async greedy(data, frames, dim) {
    const toks = [];
    for (let t = 0; t < frames; t++) {
      const logit = await this.joinerFor(data.subarray(t * dim, (t + 1) * dim), dim, this.ctx);
      let y = 0, best = logit[0];
      for (let k = 1; k < logit.length; k++) if (logit[k] > best) { best = logit[k]; y = k; }
      if (y !== 0 && y !== this.m.unk) {
        toks.push(this.piece(logit, y, t));
        this.ctx = [this.ctx[1], y];
      }
    }
    return toks;
  }
  // Log-probabilidad con temperatura 2, como sherpa-onnx (ys_probs).
  piece(logit, y, t) {
    let mx = -Infinity; for (let k = 0; k < logit.length; k++) mx = Math.max(mx, logit[k] / 2);
    let z = 0; for (let k = 0; k < logit.length; k++) z += Math.exp(logit[k] / 2 - mx);
    return { tok: this.m.syms[y], t: +((this.offset + t) * OUT_SHIFT).toFixed(2), lp: logit[y] / 2 - mx - Math.log(z) };
  }
  // Búsqueda por haz con ventaja (B.bonus por letra) para las palabras que empiezan como una del dictado. La ventaja
  // se retira si la palabra acaba siendo otra. El audio manda: una palabra que no suena parecido no la gana.
  async beam(data, frames, dim) {
    const B = DICT_BEAM, words = DICT_WORDS[this.m.lang], syms = this.m.syms;
    if (this.word == null) this.word = (this.tail.match(/[^\s]*$/) || [''])[0].toLowerCase();
    let hyps = [{ ctx: this.ctx, lp: 0, kept: 0, word: this.word, toks: null }];
    const gain = (w) => (w && words.prefixes.has(w) ? w.length * B.bonus : 0);
    const size = (w) => (w === 'oh' ? B.oh : w.length); // «oh» (cero) es tan corta que sin esto sale «or» o «of»
    const full = (w) => { const x = w.replace(/[.,;:!?-]+$/, ''); return words.words.has(x) ? size(x) * B.bonus : 0; };
    const base = gain(this.word);
    const total = (h) => h.lp + h.kept + Math.max(gain(h.word), full(h.word)) - base;
    for (let t = 0; t < frames; t++) {
      const frame = data.subarray(t * dim, (t + 1) * dim);
      const next = new Map();
      const put = (h) => {
        const k = h.key, o = next.get(k);
        if (!o) next.set(k, h);
        else { const m = Math.max(o.lp, h.lp); const lp = m + Math.log(Math.exp(o.lp - m) + Math.exp(h.lp - m)); if (h.lp > o.lp) next.set(k, h); next.get(k).lp = lp; }
      };
      for (const h of hyps) {
        const logit = await this.joinerFor(frame, dim, h.ctx);
        let mx = -Infinity; for (let k = 0; k < logit.length; k++) if (logit[k] > mx) mx = logit[k];
        let z = 0; for (let k = 0; k < logit.length; k++) z += Math.exp(logit[k] - mx);
        const norm = mx + Math.log(z);
        put({ ...h, key: h.key || '', lp: h.lp + logit[0] - norm });
        for (let y = 1; y < logit.length; y++) {
          if (y === this.m.unk || logit[y] < mx - B.range) continue;
          const tok = syms[y], starts = /^\s/.test(tok);
          const word = (starts ? tok.trim() : h.word + tok).toLowerCase();
          put({ ctx: [h.ctx[1], y], lp: h.lp + logit[y] - norm, kept: h.kept + (starts ? full(h.word) : 0), word,
            key: `${h.key || ''},${y}`, toks: { prev: h.toks, logit, y, t } });
        }
      }
      hyps = [...next.values()].sort((a, b) => total(b) - total(a)).slice(0, B.size);
    }
    const best = hyps[0], out = [];
    for (let n = best.toks; n; n = n.prev) out.push(this.piece(n.logit, n.y, n.t));
    this.ctx = best.ctx; this.word = best.word;
    return out.reverse();
  }
}

// Formas de los estados (sin el lote) a partir de los metadatos del codificador, como GetEncoderInitStates de sherpa-onnx.
export function stateShapes(meta) {
  const list = (k) => String(meta[k]).split(',').map(Number);
  const layers = list('num_encoder_layers'), dims = list('encoder_dims'), heads = list('num_heads');
  const qd = list('query_head_dims'), vd = list('value_head_dims'), left = list('left_context_len'), kern = list('cnn_module_kernels');
  const out = []; let idx = 0;
  for (let i = 0; i < dims.length; i++) {
    const key = qd[i] * heads[i], val = vd[i] * heads[i], nl = (3 * dims[i]) / 4;
    for (let j = 0; j < layers[i]; j++) {
      out.push([`cached_key_${idx}`, [left[i], 1, key], 'float32']);
      out.push([`cached_nonlin_attn_${idx}`, [1, 1, left[i], nl], 'float32']);
      out.push([`cached_val1_${idx}`, [left[i], 1, val], 'float32']);
      out.push([`cached_val2_${idx}`, [left[i], 1, val], 'float32']);
      out.push([`cached_conv1_${idx}`, [1, dims[i], Math.floor(kern[i] / 2)], 'float32']);
      out.push([`cached_conv2_${idx}`, [1, dims[i], Math.floor(kern[i] / 2)], 'float32']);
      idx++;
    }
  }
  out.push(['embed_states', [1, 128, 3, (((N_MELS - 1) / 2 | 0) - 1) / 2 | 0], 'float32']);
  out.push(['processed_lens', [1], 'int64']);
  return out;
}

// ---------- Elección del idioma de cada frase ----------
const fold = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const EN_WORDS = new Set('the and you to i it that is a of for this on my your have what we me be can was with so do in not are but just okay ok yes yeah thank hello right he she they will would about there know if at all one get go no'.split(' '));
export const ES_WORDS = new Set(fold('el la de que y en los las un una por con para es no se le lo su al del me mi yo como pero si sí más esta este está eso usted ustedes entonces bueno gracias hola qué cómo porque también hay muy ya dónde puede tiene sale').split(' '));
export const wordsIn = (t) => fold(t).match(/[a-zñ']+/g) || [];
// El punto o la coma que cierra una frase a veces llega cuando el modelo ya oye la siguiente: no debe abrirla.
function dropLeadingPunct(toks) { let k = 0; while (k < toks.length && /^\s*[.,;:!?]+\s*$/.test(toks[k].tok)) k++; return k ? toks.slice(k) : toks; }
export const textOf = (toks) => toks.map((x) => x.tok).join('').trim();
const meanLp = (toks) => toks.reduce((s, x) => s + x.lp, 0) / toks.length;

const share = (words, set) => words.filter((w) => set.has(w)).length / Math.max(1, words.length);
// > 0 inglés, < 0 español: palabras frecuentes de cada idioma en el texto de su modelo y seguridad media de cada uno.
// SURE: peso de la seguridad. Con 2 (antes 1), en ocho audios reales y de prueba, el error total baja de 16,3 a 16,0 % y no
// sube en ninguno; con 1,5 da lo mismo (v1.25.4).
const SURE = 2;
function modelScore(en, es) {
  return (share(wordsIn(textOf(en)), EN_WORDS) - share(wordsIn(textOf(es)), ES_WORDS)) * 2 + (meanLp(en) - meanLp(es)) * SURE;
}
// Inglés con acento hispano (v1.18.0): el modelo de español lo entiende y lo escribe en inglés («Thank you for calling
// Ricoma»), a menudo con más seguridad que el modelo de inglés, y la frase salía en inglés pero marcada como español.
// Lo que delata el idioma es el texto del modelo de español: si está en inglés, se dijo en inglés. Al revés no vale:
// el modelo de inglés escribe palabras inglesas sueltas sobre cualquier frase en español.
// Medido (bench/idioma/etiquetas.mjs): ver el CHANGELOG, 1.18.0.
const HEARD_ENGLISH = 2;

// Devuelve 'en' o 'es'.
export function chooseLang(en, es, prev, minWords = 3) {
  const te = textOf(en), ts = textOf(es);
  const heard = langEvidence(ts); // en qué idioma está lo que escribió el modelo de español
  const count = (t) => t.split(/\s+/).filter(Boolean).length;
  // Con menos de 3 palabras decide una palabra clara del modelo de español («Hello», «gracias»); sin ella («Okay»)
  // se mantiene el idioma de la frase anterior.
  if (prev && Math.max(count(te), count(ts)) < minWords) return heard.sum >= 1 ? 'en' : heard.sum <= -1 ? 'es' : prev;
  if (!ts) return 'en';
  if (!te) return heard.mean > 0 ? 'en' : 'es';
  const score = modelScore(en, es) + HEARD_ENGLISH * Math.max(0, heard.mean) + (prev === 'en' ? 0.3 : prev === 'es' ? -0.3 : 0);
  return score >= 0 ? 'en' : 'es';
}
// Piezas que se muestran de un tramo en inglés: las del modelo de inglés o, si no escribió nada, las del modelo de
// español cuando están en inglés.
const englishToks = (en, es) => (en.length || langEvidence(textOf(es)).mean <= 0 ? en : es);

// Idioma por tramos dentro de una frase: en una consulta con intérprete, una misma frase del detector de voz puede
// llevar una respuesta corta en un idioma y la interpretación en el otro («Sí, sí. — Yes, yes.»). La frase se parte
// donde ninguno de los dos modelos escribe nada durante `gap` segundos y cada tramo elige su idioma; los tramos de
// menos de `minWords` palabras conservan el idioma del tramo anterior.
// Medido (bench/streaming/relang.mjs): consulta médica con intérprete 23,4 % → 20,2 %; llamadas en un solo idioma
// 20,4 % → 20,5 %. Con pausas de 0,15 s empeora (24,1 %): los tramos son demasiado cortos para decidir.
// Devuelve { text, lang, parts }: parts = [{ text, lang }], tramos seguidos del mismo idioma ya unidos;
// lang = idioma del último tramo con texto (el de la frase siguiente si esta no decide).
export const SPLIT_GAP = 0.3;
// Cambio de idioma sin pausa (por ejemplo, el paciente empieza a responder en cuanto la doctora termina): no hay
// silencio común, pero el modelo de un idioma deja de escribir mientras se habla el otro. Si uno de los dos modelos
// calla al menos `silence` segundos mientras el otro escribe `minWords` palabras o más, la frase se corta en los dos
// bordes de ese silencio. Medido (relang con las piezas guardadas, v1.1.2): consulta médica con intérprete
// 21,0 % → 18,8 %; audio de la prueba 8,3 % → 3,6 % (español 14,4 → 4,8 %); inglés 3 min 16,3 → 15,1 %; inglés con
// acento 32,9 → 30,9 %; español 13 min 18,3 → 18,2 %; llamada 70 s igual (9,6 %). Con 1,0 s: médica 19,5 %; 1,5 s: 20,1 %.
export const SPLIT_SILENCE = 0.8;
const isWord = (x) => /^\s\S/.test(x.tok) && !/^\s*[.,;:!?]+\s*$/.test(x.tok);
function silenceCuts(quiet, talk, silence, minWords) {
  const cuts = [];
  if (!talk.length) return cuts;
  const q = quiet.map((x) => x.t);
  const bounds = [-Infinity, ...q, Infinity];
  for (let i = 1; i < bounds.length; i++) {
    const a = bounds[i - 1], b = bounds[i];
    const inside = talk.filter((x) => x.t > a && x.t < b);
    const words = inside.filter(isWord);
    if (words.length < minWords) continue;
    // Duración del silencio: entre las piezas del modelo callado o, en los bordes, lo que dura lo dicho en el otro.
    const span = (Number.isFinite(b) ? b : inside[inside.length - 1].t) - (Number.isFinite(a) ? a : inside[0].t);
    if (span < silence) continue;
    if (Number.isFinite(a)) cuts.push((a + words[0].t) / 2);
    if (Number.isFinite(b)) cuts.push((inside[inside.length - 1].t + b) / 2);
  }
  return cuts;
}
// Cambio de idioma sin pausa y sin que ningún modelo se calle: el modelo de español de Kroko escribe bastante bien
// el inglés corriente («your weight was good when the nurse checked it»), así que no se calla mientras se habla
// inglés y no hay silencio que marque el corte; la frase entera salía con la versión de un solo modelo. Aquí, dentro
// de cada tramo, se busca el momento en que los dos lados eligen idiomas distintos con un margen claro (la misma
// puntuación que chooseLang: palabras frecuentes de cada idioma y seguridad media de cada modelo), con al menos
// `minWords` palabras a cada lado. Se aplica hasta dos veces (inglés-español-inglés en el mismo tramo).
// `turn` = margen mínimo; 0 lo desactiva. Activado en v1.2.6 con 0,5: con la consulta médica de 652 s (prueba en
// tiempo real, v1.2.3) bajó el error de inglés de 25,4 % a 22,5 % y el de español de 31,2 % a 26,5 % (global 20,9 → 19,9 %);
// margen 1: 24,1 / 29,3 %; margen 1,5: 25,4 / 31,0 %.
export const SPLIT_TURN = 0.5;
function langScore(en, es) {
  const we = wordsIn(textOf(en)), ws = wordsIn(textOf(es));
  if (!we.length && !ws.length) return 0;
  if (!ws.length) return 1;
  if (!we.length) return langEvidence(textOf(es)).mean > 0 ? 1 : -1;
  return modelScore(en, es);
}
const wordCount = (toks) => wordsIn(textOf(toks)).length;
function turnCuts(en, es, margin, minWords, depth = 2) {
  if (depth <= 0) return [];
  // Puntos candidatos: entre dos comienzos de palabra seguidos (de cualquiera de los dos modelos).
  const times = [...new Set([...en, ...es].filter(isWord).map((x) => x.t))].sort((a, b) => a - b);
  let best = null;
  for (let i = 1; i < times.length; i++) {
    const c = (times[i - 1] + times[i]) / 2;
    const le = en.filter((x) => x.t < c), re = en.filter((x) => x.t >= c);
    const ls = es.filter((x) => x.t < c), rs = es.filter((x) => x.t >= c);
    const sl = langScore(le, ls), sr = langScore(re, rs);
    if (!sl || !sr || Math.sign(sl) === Math.sign(sr) || Math.min(Math.abs(sl), Math.abs(sr)) < margin) continue;
    // Cada lado necesita palabras suficientes en el modelo de su idioma.
    if (wordCount(sl > 0 ? le : ls) < minWords || wordCount(sr > 0 ? re : rs) < minWords) continue;
    const v = Math.min(Math.abs(sl), Math.abs(sr));
    if (!best || v > best.v) best = { c, v, le, re, ls, rs };
  }
  if (!best) return [];
  return [...turnCuts(best.le, best.ls, margin, minWords, depth - 1), best.c, ...turnCuts(best.re, best.rs, margin, minWords, depth - 1)];
}
// Turno que empieza justo antes del final de la frase: el modelo de inglés se calla y el de español escribe una o
// dos palabras («…or your back? ¿Cuándo empezó»). Con menos de `minWords` palabras ese tramo conservaba el idioma
// anterior y, como su modelo no había escrito nada, las primeras palabras del turno se perdían. Si el modelo de
// inglés calla al menos `tail` segundos al final mientras el de español escribe `tailWords` palabras o más, se corta
// ahí y el tramo se queda en español. Medido (v1.4.1, solo Kroko): prueba exigente 11,6 → 11,5 %, consulta médica
// 17,8 → 17,8 % (español 20,6 → 20,5), inglés con acento 30,9 → 30,7 %, las otras tres llamadas igual. En el sentido
// contrario (el modelo de español calla y el de inglés escribe) mejoraba la consulta (17,6 %) pero empeoraba la
// llamada en español de 13 min (18,6 → 19,0 %): el modelo de inglés escribe palabras sueltas sobre el español.
export const SPLIT_TAIL_LANGS = 'es';
export const SPLIT_TAIL = 0.4;
function tailCut(quiet, talk, tail, tailWords) {
  const qw = quiet.filter(isWord);
  if (!qw.length) return null;
  const last = quiet[quiet.length - 1].t;
  const after = talk.filter((x) => x.t > last);
  const words = after.filter(isWord);
  if (words.length < tailWords || after[after.length - 1].t - last < tail) return null;
  return (last + words[0].t) / 2;
}
// Palabra del borde en un cambio de idioma (v1.4.6). Visto en las pruebas exigentes del usuario (16-12-2026): en los
// cambios de idioma sin pausa, la palabra que queda junto al corte acababa en la línea equivocada o repetida:
// «…have a seat on the» + «[ES] bed. Señor Ramírez», «[ES] …dos veces al día. Yes,» + «[EN] I have had…»,
// «[ES] a todos. Thank» + «[EN] Thank you, doctor». El modelo de español escribe bien el inglés corriente; el de
// inglés casi nunca escribe una palabra española correcta. Por eso, si la palabra del borde en el lado español es la
// misma que escribió el modelo de inglés junto al corte (a un lado u otro), es inglés: se quita del tramo español y,
// si el tramo inglés no la tiene, se pasa a él. Hasta EDGE_WORDS palabras por borde.
export const EDGE_WORDS = 2;
const normWord = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9']/g, '');
// Palabras de una lista de piezas: [{ from, to, w }] (índices de pieza; la puntuación va con la palabra anterior).
function tokWords(toks) {
  const out = [];
  toks.forEach((x, i) => {
    const starts = /^\s/.test(x.tok) && !/^\s*[.,;:!?¿¡]+\s*$/.test(x.tok);
    if (starts || !out.length) out.push({ from: i, to: i + 1, w: normWord(x.tok) });
    else { const o = out[out.length - 1]; o.to = i + 1; o.w += normWord(x.tok); }
  });
  return out.filter((o) => o.w);
}
function fixEdges(pe, ps, langs) {
  const idx = langs.map((l, k) => (l ? k : -1)).filter((k) => k >= 0);
  for (let j = 1; j < idx.length; j++) {
    const k = idx[j - 1], n = idx[j];
    if (langs[k] === langs[n]) continue;
    const esLeft = langs[k] === 'es';
    for (let step = 0; step < EDGE_WORDS; step++) {
      const sw = tokWords(esLeft ? ps[k] : ps[n]);
      const s = esLeft ? sw[sw.length - 1] : sw[0];
      if (!s || sw.length < 2) break; // el tramo español no se queda vacío por esto
      const left = tokWords(pe[k]), right = tokWords(pe[n]);
      const eL = left[left.length - 1], eR = right[0];
      const own = esLeft ? eR : eL, other = esLeft ? eL : eR; // en el tramo inglés / en el tramo descartado
      if (own && own.w === s.w) { /* el tramo inglés ya la tiene */ }
      else if (other && other.w === s.w) {
        if (esLeft) pe[n] = [...pe[k].splice(other.from), ...pe[n]];
        else pe[k] = [...pe[k], ...pe[n].splice(0, other.to)];
      } else break;
      if (esLeft) ps[k] = ps[k].slice(0, s.from); else ps[n] = dropLeadingPunct(ps[n].slice(s.to));
    }
  }
}

export function splitLang(en, es, prev, { gap = SPLIT_GAP, minWords = 3, silence = SPLIT_SILENCE, turn = SPLIT_TURN, tail = SPLIT_TAIL, tailWords = 1, tailLangs = SPLIT_TAIL_LANGS, edge = EDGE_WORDS > 0 } = {}) {
  const all = [...en, ...es].map((x) => x.t).sort((a, b) => a - b);
  let cuts = [];
  for (let i = 1; i < all.length; i++) if (all[i] - all[i - 1] >= gap) cuts.push((all[i] + all[i - 1]) / 2);
  // Cortes del final de turno: el tramo que dejan detrás debe quedarse con el idioma del modelo que escribe.
  const tails = [];
  if (tail) for (const [q, t, l] of [[en, es, 'es'], [es, en, 'en']]) { if (!tailLangs.includes(l)) continue; const c = tailCut(q, t, tail, tailWords); if (c != null) tails.push(c); }
  cuts.push(...tails);
  cuts.sort((a, b) => a - b);
  if (silence) {
    cuts.push(...silenceCuts(en, es, silence, minWords), ...silenceCuts(es, en, silence, minWords));
    // Ordenados y sin cortes casi repetidos (menos de 0,3 s entre sí).
    // Si dos cortes casi coinciden y uno es de final de turno, se conserva ese.
    const kept = [];
    for (const c of cuts.sort((a, b) => a - b)) {
      const k = kept.length - 1;
      if (k < 0 || c - kept[k] >= 0.3) kept.push(c);
      else if (tails.includes(c)) kept[k] = c;
    }
    cuts = kept;
  }
  if (turn) {
    const bounds = [-Infinity, ...cuts, Infinity]; const more = [];
    for (let i = 1; i < bounds.length; i++) {
      const inside = (x) => x.t >= bounds[i - 1] && x.t < bounds[i];
      more.push(...turnCuts(en.filter(inside), es.filter(inside), turn, minWords));
    }
    if (more.length) cuts = [...cuts, ...more].sort((a, b) => a - b);
  }
  if (!cuts.length) {
    const lang = chooseLang(en, es, prev, minWords); const text = textOf(lang === 'en' ? englishToks(en, es) : es);
    const shown = labelFor(text, lang);
    return { text, lang: shown, parts: text ? [{ text, lang: shown }] : [] };
  }
  const pieces = (toks) => {
    const out = Array.from({ length: cuts.length + 1 }, () => []);
    let k = 0, last = -Infinity;
    for (const x of toks) {
      // Se cambia de tramo al empezar una palabra; tras una pausa del modelo, la pieza empieza palabra aunque no
      // lleve espacio delante («ando» después de 4 s callado no es el final de «back.»).
      while (k < cuts.length && x.t >= cuts[k] && (/^\s/.test(x.tok) || x.t - last >= 1)) k++;
      out[k].push(x); last = x.t;
    }
    return out;
  };
  const pe = pieces(en).map(dropLeadingPunct), ps = pieces(es).map(dropLeadingPunct);
  // Idioma de cada tramo.
  const langs = []; let lang = prev;
  for (let k = 0; k < pe.length; k++) {
    const a = pe[k], b = ps[k];
    if (!a.length && !b.length) { langs.push(null); continue; }
    // Tramo final de un turno nuevo (ver SPLIT_TAIL): solo un modelo escribe y se queda con su idioma.
    const isTail = k && tails.includes(cuts[k - 1]);
    const l = isTail && !a.some(isWord) ? 'es' : isTail && !b.some(isWord) ? 'en' : chooseLang(a, b, lang, minWords);
    langs.push(l);
    if ((l === 'en' ? englishToks(a, b) : b).length) lang = l;
  }
  if (edge) fixEdges(pe, ps, langs);
  const groups = []; lang = prev;
  for (let k = 0; k < pe.length; k++) {
    const l = langs[k];
    if (!l) continue;
    const t = l === 'en' ? englishToks(pe[k], ps[k]) : ps[k];
    if (!t.length) continue;
    const g = groups[groups.length - 1];
    if (g && g.lang === l) { if (!/^\s/.test(t[0].tok)) g.toks.push({ tok: ' ' }); g.toks.push(...t); } else groups.push({ lang: l, toks: [...t], from: k ? cuts[k - 1] : null });
    lang = l;
  }
  // at: segundos (en la escala de las piezas) del corte donde empieza el tramo; null en el primero. Sirve para
  // partir el audio de la frase y corregir cada tramo con Whisper en su idioma (ver main.js, corrector).
  const parts = [];
  groups.forEach((g, i) => {
    const text = textOf(g.toks); if (!text) return;
    // El idioma del tramo ya unido se comprueba con su texto; si pasa a ser el del tramo anterior, se unen.
    const l = labelFor(text, g.lang), last = parts[parts.length - 1];
    if (last && last.lang === l) last.text += ' ' + text;
    else parts.push({ text, lang: l, at: i && parts.length ? g.from : null });
  });
  if (parts.length) lang = parts[parts.length - 1].lang;
  return { text: parts.map((g) => g.text).join(' '), lang: lang || 'en', parts };
}

// Tramos de audio de una frase con dos idiomas, para que Whisper transcriba cada uno con su idioma (v1.4.1).
// parts: partes de splitLang (con `at`); start: segundos (en la escala de las piezas) en que empieza el audio de la
// frase; samples: muestras de ese audio. Kroko escribe cada palabra unos 0,25 s después de oírla (medido con la
// prueba exigente: mediana 0,24 s), así que el corte se adelanta `shift` segundos. Devuelve [{ from, to, lang }]
// (muestras) o null si la frase no cambia de idioma.
export const SPLIT_SHIFT = 0.25;
export function partPieces(parts, start, samples, shift = SPLIT_SHIFT) {
  if (start == null || !parts || parts.length < 2 || new Set(parts.map((p) => p.lang)).size < 2) return null;
  const bounds = [0];
  for (const p of parts.slice(1)) {
    if (typeof p.at !== 'number') return null;
    const at = Math.round((p.at - shift - start) * SR);
    bounds.push(Math.min(samples, Math.max(bounds[bounds.length - 1], at)));
  }
  bounds.push(samples);
  return parts.map((p, i) => ({ from: bounds[i], to: bounds[i + 1], lang: p.lang }));
}

// Junta las piezas de los dos modelos y las reparte en frases. Las frases las marca el detector de voz de la
// aplicación (Segmenter); el texto de una frase se da por definitivo cuando los dos modelos ya procesaron el
// audio hasta un poco después de su final.
// Margen tras el final de la frase antes de darla por definitiva: 0,15 s da la misma precisión que 0,3 s en las
// llamadas reales (20,0 %) y adelanta la frase unos 0,1 s; sin margen se pierde algo (20,2 %).
export const READY_MARGIN = 0.15;
// Si lo oído termina menos de WORD_S después de la última pieza de la frase, el resto de esa palabra puede venir en el
// bloque siguiente: se espera a tenerlo, para no partirla entre dos líneas («como el mexi / cano»).
export const WORD_S = 0.25;

const GAP = '…';
const RECALL_EVERY = 3;
const RECALL_LATE = 2.5; // dos bloques de 1,28 s; con uno solo, aplicarla o no da un error parecido
const wordsNum = (t) => t.split(/\s+/).filter(Boolean).length;
const BLOCK_S = 1.41; // audio que necesita cada bloque
export class DualStream {
  // langs: idiomas que se escuchan; con el idioma fijado en Ajustes solo funciona su modelo.
  constructor(langs = ['en', 'es']) {
    this.langs = langs; this.toks = { en: [], es: [] }; this.until = { en: Infinity, es: Infinity };
    for (const l of langs) this.until[l] = 0;
    this.pending = []; this.prev = null; this.lastEnd = 0;
    this.closed = -Infinity; // final de la última frase definitiva
    this.gaps = []; // tramos que algún modelo no escuchó (ver skip)
    this.turn = SPLIT_TURN; // margen del corte por cambio de idioma (0: sin él)
    this.spoken = { en: 0, es: 0 }; this.keepAt = null; this.turns = 0; // ver memory()
    this.log = null; // si es una lista, la prueba de precisión guarda aquí las piezas de cada frase definitiva
  }
  pick(en, es) { return this.langs.length === 1 ? this.langs[0] : chooseLang(en, es, this.prev); }
  // Texto de una frase con el idioma elegido por tramos (con un solo modelo, todo en su idioma).
  split(en, es) {
    if (this.langs.length === 2) return splitLang(en, es, this.prev, this.turn ? { turn: this.turn } : undefined);
    const lang = this.langs[0]; const text = textOf(lang === 'en' ? en : es);
    return { text, lang, parts: text ? [{ text, lang }] : [] };
  }
  add(lang, toks, until) {
    for (const x of toks) if (!this.gaps.some((g) => x.t > g.from && x.t < g.to)) this.put(lang, x);
    this.until[lang] = until;
    const h = this.heard;
    if (this.gaps.length) this.gaps = this.gaps.filter((g) => g.to > h);
  }
  // Frase cerrada por el detector de voz: end = segundos desde el inicio de la secuencia.
  endPhrase(id, end, info = {}) { const e = Math.max(end, this.lastEnd); this.pending.push({ id, end: e, info }); this.lastEnd = e; }
  // Piezas de un idioma hasta el final de la frase, sin partir la última palabra.
  take(lang, end) {
    const a = this.toks[lang]; let n = 0;
    while (n < a.length && a[n].t <= end) n++;
    while (n < a.length && n > 0 && !/^\s/.test(a[n].tok)) n++;
    return dropLeadingPunct(a.splice(0, n));
  }
  // ¿Puede faltar el final de la última palabra de una frase que acaba en `end`? Solo se mira el idioma que se habla.
  cut(end) {
    const cutIn = (l) => { const a = this.toks[l], x = a[a.length - 1]; return !!x && x.t <= end + WORD_S && this.until[l] - x.t < WORD_S && this.until[l] < end + 1; };
    if (!cutIn('en') && !cutIn('es')) return false;
    const of = (l) => this.toks[l].filter((x) => x.t <= end + WORD_S), { parts } = this.split(of('en'), of('es'));
    return parts.length > 0 && cutIn(parts[parts.length - 1].lang);
  }
  // Frases ya definitivas: [{ id, text, lang, info }].
  ready(margin = READY_MARGIN) {
    const out = [];
    while (this.pending.length && Math.min(this.until.en, this.until.es) >= this.pending[0].end + margin) {
      if (margin > 0 && this.cut(this.pending[0].end)) break;
      const p = this.pending.shift();
      this.closed = p.end;
      const en = this.take('en', p.end), es = this.take('es', p.end);
      if (this.log) this.log.push({ end: p.end, en, es });
      const { text, lang, parts } = this.split(en, es);
      if (text) this.prev = lang;
      const last = parts[parts.length - 1], n = last ? wordsNum(last.text) : 0;
      if (n >= 4) this.spoken[last.lang]++;
      if (n >= 3 && last.lang === 'es') this.keepAt = p.end + 0.3;
      // lang: idioma del primer tramo (el de la línea que sustituye al texto en vivo); parts: una línea por idioma.
      out.push({ id: p.id, text, lang: parts.length ? parts[0].lang : lang, parts, end: p.end, info: p.info });
    }
    return out;
  }
  // Texto que ya hay de cada frase cerrada que aún no es definitiva: [{ id, text, lang }].
  waiting() {
    let from = -Infinity;
    return this.pending.map((p) => {
      const of = (l) => dropLeadingPunct(this.toks[l].filter((x) => x.t > from && x.t <= p.end));
      const { text, parts, lang } = this.split(of('en'), of('es'));
      from = p.end;
      return { id: p.id, text, lang: parts.length ? parts[0].lang : lang };
    });
  }
  // Segundos que ya escucharon todos los modelos.
  get heard() { return Math.min(this.until.en, this.until.es); }
  // Se quita lo que solo escuchó el modelo que va por delante: sin la versión del otro no se puede elegir el idioma.
  trim() { const h = this.heard; for (const l of this.langs) this.toks[l] = this.toks[l].filter((x) => x.t <= h); }
  // Idioma que se habla en el punto al que llegaron los modelos: el de la frase en curso si ya tiene 3 palabras; si no, null.
  speaking() {
    const h = this.heard;
    let from = this.closed;
    for (const p of this.pending) if (p.end <= h) from = p.end;
    const of = (l) => this.toks[l].filter((x) => x.t > from && x.tok !== GAP);
    const en = of('en'), es = of('es');
    if (Math.max(...[en, es].map((a) => textOf(a).split(/\s+/).filter(Boolean).length)) < 3) return null;
    const { parts } = this.split(en, es);
    return parts.length ? parts[parts.length - 1].lang : null;
  }
  // Memoria del modelo de español (ver KrokoStream.remember). Se llama con cada bloque del modelo de inglés, después de
  // ready(). Devuelve { keep } (segundo en que terminó una frase en español: guardar), { recall: true, at } (se hablaba
  // inglés en el segundo `at`: devolvérsela) o null. Solo en conversaciones con los dos idiomas (3 frases en español o más): en las llamadas en
  // inglés con acento, el modelo de español ayuda más si sigue «en inglés». Cada RECALL_EVERY bloques: en todos empeora
  // el inglés. Medido con SURE = 2: consulta médica 17,1 → 15,9 % (español 19,5 → 15,4), prueba exigente 9,6 → 9,4 %.
  memory(live) {
    if (this.langs.length < 2) return null;
    const keep = this.keepAt; this.keepAt = null;
    const l = live && live.parts && live.parts[live.parts.length - 1];
    const recall = !!l && l.lang === 'en' && wordsNum(l.text) >= 3 && ++this.turns % RECALL_EVERY === 0 && this.spoken.es >= 3;
    return keep != null || recall ? { keep, recall, at: this.until.en } : null;
  }
  // Secuencia nueva tras un silencio largo: se conserva lo aprendido de la conversación.
  follow(old) { this.prev = old.prev; this.spoken = old.spoken; return this; }
  // El modelo `lang` no escuchó de `from` a `to`. Si se estaba hablando en el otro idioma, no se pierde nada: vale lo que
  // escribió el otro modelo (devuelve false). Si no, ese tramo no cuenta en ninguno de los dos y, con mark, queda señalado
  // con «…» en su frase.
  skip(from, to, mark, lang = null) {
    const l = lang && this.langs.length === 2 ? this.speaking() : null;
    if (l && l !== lang) return false;
    this.gaps.push({ from, to });
    for (const l of this.langs) {
      this.toks[l] = this.toks[l].filter((x) => x.t <= from || x.t >= to);
      if (mark) this.put(l, { tok: GAP, t: from, lp: -1 });
    }
    return true;
  }
  put(lang, x) {
    const a = this.toks[lang]; let n = a.length;
    while (n > 0 && a[n - 1].t > x.t) n--;
    if (x.tok === GAP && ((a[n - 1] || {}).tok === GAP || (a[n] || {}).tok === GAP)) return;
    a.splice(n, 0, x);
  }
  // Texto provisional de la frase en curso (lo que aún no pertenece a ninguna frase cerrada).
  live() {
    const after = this.pending.length ? this.pending[this.pending.length - 1].end : -Infinity;
    const en = dropLeadingPunct(this.toks.en.filter((x) => x.t > after)), es = dropLeadingPunct(this.toks.es.filter((x) => x.t > after));
    const { text, lang, parts } = this.split(en, es);
    return { text, lang, parts };
  }
}
