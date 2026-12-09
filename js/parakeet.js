// Parakeet TDT 0.6B v3 (NVIDIA, licencia CC-BY-4.0) con ONNX Runtime: reconocimiento de inglés, español y
// otros 23 idiomas europeos con un solo modelo, sin elegir el idioma. Exportación int8 del proyecto sherpa-onnx.
// Este archivo no depende del navegador: el mismo código se usa en el banco de pruebas (bench/) con Node.js.
import { splitPoint } from './score.js';

const N_FFT = 512, WIN = 400, HOP = 160, N_MELS = 128, SR = 16000;
const BLANK = 8192, VOCAB = 8193, DURATIONS = [0, 1, 2, 3, 4];
const PRED = 640, ENC = 1024;

// ---------- Características: espectrograma mel logarítmico como el preprocesador de NeMo ----------
function hzToMel(f) { return f < 1000 ? f / (200 / 3) : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27); }
function melToHz(m) { return m < 15 ? m * 200 / 3 : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)); }
function melFilters() {
  const bins = N_FFT / 2 + 1;
  const fft = Float64Array.from({ length: bins }, (_, i) => (i * SR) / N_FFT);
  const top = hzToMel(SR / 2);
  const pts = Array.from({ length: N_MELS + 2 }, (_, i) => melToHz((top * i) / (N_MELS + 1)));
  const W = [];
  for (let m = 0; m < N_MELS; m++) {
    const lo = pts[m], c = pts[m + 1], hi = pts[m + 2], norm = 2 / (hi - lo);
    const row = new Float32Array(bins); let first = -1, last = -1;
    for (let k = 0; k < bins; k++) {
      const v = Math.max(0, Math.min((fft[k] - lo) / (c - lo), (hi - fft[k]) / (hi - c)));
      if (v > 0) { row[k] = v * norm; if (first < 0) first = k; last = k; }
    }
    W.push({ row, first: Math.max(first, 0), last });
  }
  return W;
}
const FILTERS = melFilters();
// Ventana de Hann simétrica de 400 muestras, centrada en 512.
const WINDOW = (() => { const w = new Float32Array(N_FFT); const off = (N_FFT - WIN) / 2; for (let i = 0; i < WIN; i++) w[off + i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)); return w; })();
// FFT real de 512 puntos (radix 2).
const REV = (() => { const r = new Uint16Array(N_FFT); for (let i = 0, j = 0; i < N_FFT; i++) { r[i] = j; let b = N_FFT >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b; } return r; })();
const COS = Float64Array.from({ length: N_FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N_FFT));
const SIN = Float64Array.from({ length: N_FFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N_FFT));
function powerSpectrum(frame, re, im, out) {
  for (let i = 0; i < N_FFT; i++) { re[REV[i]] = frame[i]; im[i] = 0; }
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
  for (let k = 0; k <= N_FFT / 2; k++) out[k] = re[k] * re[k] + im[k] * im[k];
}

// Devuelve { data: Float32Array [128 x T], frames: T }.
export function features(audio) {
  const n = audio.length;
  const x = new Float32Array(n + N_FFT);
  const pad = N_FFT / 2;
  if (n) x[pad] = audio[0];
  for (let i = 1; i < n; i++) x[pad + i] = audio[i] - 0.97 * audio[i - 1];
  const T = Math.max(1, 1 + Math.floor((x.length - N_FFT) / HOP));
  const out = new Float32Array(N_MELS * T);
  const frame = new Float32Array(N_FFT), re = new Float64Array(N_FFT), im = new Float64Array(N_FFT), pow = new Float64Array(N_FFT / 2 + 1);
  for (let t = 0; t < T; t++) {
    const s = t * HOP;
    for (let i = 0; i < N_FFT; i++) frame[i] = (x[s + i] || 0) * WINDOW[i];
    powerSpectrum(frame, re, im, pow);
    for (let m = 0; m < N_MELS; m++) {
      const f = FILTERS[m]; let e = 0;
      for (let k = f.first; k <= f.last; k++) e += f.row[k] * pow[k];
      out[m * T + t] = Math.log(e + 5.960464477539063e-8);
    }
  }
  // Normalización por banda (media 0, desviación 1), como normalize: per_feature.
  for (let m = 0; m < N_MELS; m++) {
    const row = out.subarray(m * T, (m + 1) * T);
    let mean = 0; for (let t = 0; t < T; t++) mean += row[t]; mean /= T;
    let v = 0; for (let t = 0; t < T; t++) v += (row[t] - mean) ** 2;
    const sd = Math.sqrt(v / Math.max(1, T - 1)) + 1e-5;
    for (let t = 0; t < T; t++) row[t] = (row[t] - mean) / sd;
  }
  return { data: out, frames: T };
}

// ---------- Idioma del texto (para la etiqueta EN/ES de cada línea) ----------
const ES_WORDS = new Set('que de la el en y los las un una por para con es se lo su al del como pero más muy sí está estoy usted gracias hola bueno entonces porque cuando también esto eso yo tu ya hay le me mi nos ha he fue ser son tiene puede'.split(' '));
const EN_WORDS = new Set('the and to of a in is it you that i for on with this be are was have not but they he she we my your so do at what can will just okay yes yeah oh thank please there me him her our'.split(' '));
export function languageOf(text, fallback = 'en') {
  if (/[ñ¿¡áéíóú]/i.test(text)) return 'es';
  let es = 0, en = 0;
  for (const w of text.toLowerCase().match(/[a-zñáéíóúü']+/g) || []) { if (ES_WORDS.has(w)) es++; if (EN_WORDS.has(w)) en++; }
  return es > en ? 'es' : en > es ? 'en' : fallback;
}

// ---------- Modelo ----------
// ort: módulo de ONNX Runtime (web o node). files: { encoder, decoder, joiner } (ruta o bytes) y tokens (texto).
export async function createParakeet(ort, files, sessionOptions = {}) {
  const so = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', ...sessionOptions };
  const encoder = await ort.InferenceSession.create(files.encoder, so);
  const decoder = await ort.InferenceSession.create(files.decoder, so);
  const joiner = await ort.InferenceSession.create(files.joiner, so);
  const vocab = files.tokens.split('\n').filter(Boolean).map((l) => l.slice(0, l.lastIndexOf(' ')));

  const zeros = () => new ort.Tensor('float32', new Float32Array(2 * PRED), [2, 1, PRED]);
  async function predict(token, state) {
    const o = await decoder.run({
      targets: new ort.Tensor('int32', Int32Array.from([token]), [1, 1]),
      target_length: new ort.Tensor('int32', Int32Array.from([1]), [1]),
      'states.1': state[0], 'onnx::Slice_3': state[1],
    });
    return { out: o.outputs, state: [o.states, o['162']] };
  }

  // Decodificación voraz TDT: en cada paso el modelo elige un token y cuántos fotogramas avanzar.
  async function transcribe(audio, { blankPenalty = 0 } = {}) {
    const f = features(audio);
    const enc = await encoder.run({
      audio_signal: new ort.Tensor('float32', f.data, [1, N_MELS, f.frames]),
      length: new ort.Tensor('int64', BigInt64Array.from([BigInt(f.frames)]), [1]),
    });
    const E = enc.outputs.data; const T = Number(enc.encoded_lengths.data[0]); const stride = enc.outputs.dims[2];
    const col = new Float32Array(ENC);
    let pred = await predict(BLANK, [zeros(), zeros()]);
    let next = null; // predicción tras el último token emitido (se calcula solo si hace falta)
    const tokens = []; let lp = 0; let t = 0; let perFrame = 0;
    while (t < T) {
      for (let d = 0; d < ENC; d++) col[d] = E[d * stride + t];
      const j = await joiner.run({ encoder_outputs: new ort.Tensor('float32', col, [1, ENC, 1]), decoder_outputs: pred.out });
      const L = j.outputs.data;
      let k = 0, max = -Infinity;
      for (let v = 0; v < VOCAB; v++) { const s = v === BLANK ? L[v] - blankPenalty : L[v]; if (s > max) { max = s; k = v; } }
      let dk = 0; for (let v = 1; v < DURATIONS.length; v++) if (L[VOCAB + v] > L[VOCAB + dk]) dk = v;
      let dur = DURATIONS[dk];
      if (k !== BLANK) {
        let z = 0; for (let v = 0; v < VOCAB; v++) z += Math.exp(L[v] - L[k]);
        lp -= Math.log(z);
        tokens.push(k);
        next = await predict(k, pred.state); pred = next; perFrame++;
      }
      if (dur === 0 && (k === BLANK || perFrame >= 10)) dur = 1;
      if (dur > 0) perFrame = 0;
      t += dur;
    }
    const text = tokens.map((i) => vocab[i]).join('').replace(/▁/g, ' ').replace(/\s+/g, ' ').trim();
    return { text, score: tokens.length ? lp / tokens.length : -Infinity };
  }
  return { transcribe };
}

// ---------- Frase completa ----------
// Margen de silencio alrededor de la frase: sin él, Parakeet a veces omite la primera o la última palabra.
const PRE = 4800, POST = 9600;
// Penalización del símbolo «blank»: sin ella, Parakeet a veces omite un turno entero cuando cambia quien habla.
export const BLANK_PENALTY = 0.5;
function padded(audio) {
  const a = new Float32Array(PRE + audio.length + POST);
  a.set(audio, PRE);
  return a;
}

// Transcribe una frase. Si alguien cambia de idioma sin pausa suficiente, Parakeet suele transcribir solo
// uno de los dos idiomas: se detecta porque sale poco texto para la duración, y entonces se corta en la
// pausa interna más larga y se transcribe cada parte. Devuelve { text, lang, score, parts? }.
export async function transcribePhrase(model, audio, lastLang = 'en', { split = true, blankPenalty = BLANK_PENALTY } = {}) {
  const run = async (a) => { const r = await model.transcribe(padded(a), { blankPenalty }); return { ...r, lang: languageOf(r.text, lastLang) }; };
  const r = await run(audio);
  const seconds = audio.length / SR;
  if (!split || seconds < 3 || r.text.length / seconds >= 11) return r;
  const at = splitPoint(audio);
  if (at < SR || audio.length - at < SR) return r;
  const a = await run(audio.slice(0, at));
  const b = await run(audio.slice(at));
  if (!a.text || !b.text) return r;
  if (a.lang !== b.lang) return { ...a, parts: [a, b] };
  const text = `${a.text} ${b.text}`;
  return text.length >= r.text.length * 1.3 ? { text, lang: a.lang, score: (a.score + b.score) / 2 } : r;
}
