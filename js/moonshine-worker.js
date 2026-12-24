// Web Worker: reconocimiento de voz con Moonshine (Transformers.js).
// Moonshine no rellena el audio hasta 30 s como Whisper: su coste crece con la duración real de la frase,
// así que se puede recalcular el texto provisional varias veces por segundo, incluso con CPU.
// Dos motores en paralelo: Moonshine inglés (tiny o base) y Moonshine español (base es). Cada frase se
// transcribe con los dos y se conserva la versión más probable; con un solo idioma elegido, lo que se
// diga en el otro idioma se omite (como en los subtítulos en directo de Windows).

import { ui } from './i18n.js';
import {
  AutoTokenizer,
  AutoProcessor,
  MoonshineForConditionalGeneration,
  Tensor,
  env,
} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
import { meanLogProb, pickBest, disposeOutputs, shouldCheckSplit, splitByLanguage } from './score.js';
import { beamSearch } from './beam.js';
import { installRobustFetch, downloadInfo } from './download.js';

env.allowLocalModels = false;
// Las descargas de huggingface.co se reintentan y se reanudan si la conexión se corta (ver download.js).
installRobustFetch();

const MOONSHINE = {
  en: { tiny: 'onnx-community/moonshine-tiny-ONNX', base: 'onnx-community/moonshine-base-ONNX' },
  // Modelo base en español de Moonshine AI (licencia comunitaria: gratis para personas y empresas pequeñas), en ONNX.
  es: 'izaaku16/moonshine-base-es-ONNX',
};
// Todo en q8 sobre WebAssembly: funciona en cualquier PC (también Chrome 109 en Windows 7) y Moonshine ya es ligero.
const OPTS = { dtype: 'q8', device: 'wasm' };

const asr = {}; // { en: { model, processor, tokenizer }, es: {...} }
const segLang = new Map(); // idioma ya decidido de cada frase (para el texto provisional)
let lastLang = 'en';

function progress_callback(p) {
  if (p.status === 'progress' || p.status === 'initiate' || p.status === 'done') {
    self.postMessage({ type: 'progress', file: p.file, loaded: p.loaded || 0, total: p.total || 0, status: p.status });
  }
}

async function loadMoonshine(id) {
  const [tokenizer, processor, model] = await Promise.all([
    AutoTokenizer.from_pretrained(id, { progress_callback }),
    AutoProcessor.from_pretrained(id, { progress_callback }),
    MoonshineForConditionalGeneration.from_pretrained(id, { ...OPTS, progress_callback }),
  ]);
  return { tokenizer, processor, model };
}

async function load({ modelKey }) {
  const size = modelKey === 'tiny' ? 'tiny' : 'base';
  // Siempre los dos idiomas: también con un solo idioma elegido hacen falta ambos para omitir el otro.
  await Promise.all([
    loadMoonshine(MOONSHINE.en[size]).then((m) => { asr.en = m; }),
    loadMoonshine(MOONSHINE.es).then((m) => { asr.es = m; }),
  ]);
  self.postMessage({ type: 'status', message: ui('Preparando el modelo…') });
  for (const k of Object.keys(asr)) await run(asr[k], new Float32Array(16000));
  self.postMessage({ type: 'ready', device: 'wasm', model: 'moonshine-' + size });
}

// El codificador se ejecuta una sola vez por modelo y frase; su resultado se reutiliza para transcribir,
// puntuar y, si hace falta, para la búsqueda en haz (antes se calculaba hasta tres veces).
async function encode(m, audio) {
  const inputs = await m.processor(audio);
  return m.model._prepare_encoder_decoder_kwargs_for_generation({
    inputs_tensor: inputs.input_values,
    model_inputs: { ...inputs },
    model_input_name: 'input_values',
    generation_config: m.model.generation_config,
  });
}

async function run(m, audio, withScore = false, enc = null) {
  const inputs = enc || await encode(m, audio);
  const seconds = audio.length / 16000;
  const out = await m.model.generate({
    ...inputs,
    // Moonshine produce unos 6,5 tokens por segundo de voz como mucho; así un bucle no se alarga.
    max_new_tokens: Math.min(200, Math.ceil(seconds * 6.5) + 10),
    repetition_penalty: 1.1,
  });
  const text = (m.tokenizer.batch_decode(out, { skip_special_tokens: true })[0] || '').trim();
  if (!withScore) return { text, score: 0 };
  const ids = Array.from(out.data, Number);
  const pass = await m.model({ ...inputs, decoder_input_ids: new Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]) });
  const score = meanLogProb(pass.logits, ids, 1);
  disposeOutputs(pass);
  return { text, score };
}

// Segunda pasada para frases dudosas (por ejemplo, con voces de fondo): búsqueda en haz con 3 hipótesis.
// En las pruebas redujo el error con voces de fondo a 10 dB de 9,9 % a 6,1 %. Solo se usa cuando la
// confianza es baja, para no perder el tiempo real en equipos antiguos.
const LOW_CONFIDENCE = -0.15;
async function refine(m, audio, enc) {
  const inputs = enc || await encode(m, audio);
  const maxNew = Math.min(200, Math.ceil((audio.length / 16000) * 6.5) + 10);
  const r = await beamSearch(m.model, inputs, 'input_values', Tensor, { K: 3, penalty: 1.1, maxNew });
  return (m.tokenizer.decode(r.ids, { skip_special_tokens: true }) || '').trim();
}

// Transcribe con los dos motores y se queda con la versión más probable.
async function runBoth(audio) {
  const enc = { en: await encode(asr.en, audio), es: await encode(asr.es, audio) };
  const en = { ...(await run(asr.en, audio, true, enc.en)), lang: 'en' };
  const es = { ...(await run(asr.es, audio, true, enc.es)), lang: 'es' };
  const best = pickBest([en, es]);
  return { best, other: best === en ? es : en, enc };
}

// Modo ligero (light), cuando la aplicación se está quedando atrás (por ejemplo, en un teléfono): una sola
// pasada con el idioma ya decidido para la frase, sin división por idiomas ni búsqueda en haz. Cuesta
// alrededor de la cuarta parte; solo se prueba el otro idioma si el resultado es muy dudoso.
const DOUBTFUL = -0.35;
async function transcribeLight(segment, audio, lang) {
  const fixed = lang === 'en' || lang === 'es';
  const l = fixed ? lang : segLang.get(segment) || lastLang;
  let r = { ...(await run(asr[l], audio, !fixed)), lang: l };
  if (!fixed && r.score < DOUBTFUL) {
    const o = l === 'en' ? 'es' : 'en';
    r = pickBest([r, { ...(await run(asr[o], audio, true)), lang: o }]);
  }
  return r;
}

// lang: idioma elegido por el usuario ('auto' = inglés y español).
async function transcribe({ kind, segment, audio, lang, light }) {
  let r;
  if (kind === 'final' && light) {
    r = await transcribeLight(segment, audio, lang);
    segLang.delete(segment);
    lastLang = r.lang;
  } else if (kind === 'final' || (!light && !segLang.has(segment) && audio.length >= 16000)) {
    // Al cerrar la frase, o la primera vez que hay al menos 1 s de voz, se comparan los dos idiomas.
    const both = await runBoth(audio);
    r = both.best;
    // Al cerrar la frase: si parece contener los dos idiomas, se transcribe cada parte por separado.
    if (kind === 'final' && shouldCheckSplit(both.best, both.other, audio.length)) {
      const parts = await splitByLanguage(audio, runBoth);
      if (parts) r = { ...parts[0], parts };
    }
    if (kind === 'final' && !r.parts && r.score < LOW_CONFIDENCE && r.score > -Infinity) {
      try {
        const text = await refine(asr[r.lang], audio, both.enc[r.lang]);
        if (/[0-9A-Za-zÀ-ÿ]/.test(text)) r = { ...r, text };
      } catch (e) { /* si la segunda pasada falla, se conserva el texto de la primera */ }
    }
    segLang.set(segment, r.lang);
    if (segLang.size > 50) segLang.delete(segLang.keys().next().value);
    lastLang = r.lang;
  } else {
    // Texto provisional: solo el motor del idioma ya decidido para esta frase.
    const l = segLang.get(segment) || (lang === 'en' || lang === 'es' ? lang : lastLang);
    r = { ...(await run(asr[l], audio)), lang: l };
  }
  // Con un solo idioma elegido, lo que se diga en el otro se omite.
  if (lang === 'en' || lang === 'es') {
    if (r.parts) { const keep = r.parts.find((p) => p.lang === lang); return keep ? { text: keep.text, lang } : { text: '', lang: r.lang }; }
    if (r.lang !== lang) return { text: '', lang: r.lang };
  }
  return r;
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') {
      await load(msg);
    } else if (msg.type === 'transcribe') {
      const t0 = performance.now();
      const r = await transcribe(msg);
      self.postMessage({ type: 'result', kind: msg.kind, segment: msg.segment, text: r.text, lang: r.lang, parts: r.parts ? r.parts.map((p) => ({ text: p.text, lang: p.lang })) : undefined, ms: Math.round(performance.now() - t0), seconds: msg.audio.length / 16000 });
    }
  } catch (err) {
    self.postMessage({ type: 'error', kind: msg.kind, segment: msg.segment, message: String((err && err.message) || err), ...downloadInfo(err) });
  }
};
