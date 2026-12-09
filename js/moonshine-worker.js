// Web Worker: reconocimiento de voz con Moonshine (Transformers.js).
// Moonshine no rellena el audio hasta 30 s como Whisper: su coste crece con la duración real de la frase,
// así que se puede recalcular el texto provisional varias veces por segundo, incluso con CPU.
// Inglés: Moonshine tiny o base. Español: Moonshine base es. Para saber si una frase es inglés o español
// se usa Whisper tiny una sola vez por frase (Moonshine no detecta el idioma).

import {
  AutoTokenizer,
  AutoProcessor,
  MoonshineForConditionalGeneration,
  WhisperForConditionalGeneration,
  Tensor,
  env,
} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

env.allowLocalModels = false;

const MOONSHINE = {
  en: { tiny: 'onnx-community/moonshine-tiny-ONNX', base: 'onnx-community/moonshine-base-ONNX' },
  // Modelo base en español de Moonshine AI (licencia comunitaria: gratis para personas y empresas pequeñas), en ONNX.
  es: 'izaaku16/moonshine-base-es-ONNX',
};
const LID_MODEL = 'onnx-community/whisper-tiny';
// Todo en q8 sobre WebAssembly: funciona en cualquier PC (también Chrome 109 en Windows 7) y Moonshine ya es ligero.
const OPTS = { dtype: 'q8', device: 'wasm' };

const asr = {}; // { en: { model, processor, tokenizer }, es: {...} }
let lid = null; // { model, processor, ids: { en, es }, sot }
const segLang = new Map(); // idioma ya detectado de cada frase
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

async function loadLid() {
  const [processor, model] = await Promise.all([
    AutoProcessor.from_pretrained(LID_MODEL, { progress_callback }),
    WhisperForConditionalGeneration.from_pretrained(LID_MODEL, {
      dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, device: 'wasm', progress_callback,
    }),
  ]);
  const gc = model.generation_config;
  return { processor, model, sot: gc.decoder_start_token_id, ids: { en: gc.lang_to_id['<|en|>'], es: gc.lang_to_id['<|es|>'] } };
}

async function load({ modelKey, lang }) {
  const size = modelKey === 'tiny' ? 'tiny' : 'base';
  const jobs = [];
  if (lang !== 'es') jobs.push(loadMoonshine(MOONSHINE.en[size]).then((m) => { asr.en = m; }));
  if (lang !== 'en') jobs.push(loadMoonshine(MOONSHINE.es).then((m) => { asr.es = m; }));
  if (lang === 'auto') jobs.push(loadLid().then((m) => { lid = m; }));
  await Promise.all(jobs);
  self.postMessage({ type: 'status', message: 'Preparando el modelo…' });
  for (const k of Object.keys(asr)) await run(asr[k], new Float32Array(16000));
  if (lid) await detectLang(new Float32Array(16000));
  self.postMessage({ type: 'ready', device: 'wasm', model: 'moonshine-' + size });
}

// Whisper tiny: solo se mira el primer paso del decodificador y se comparan los tokens <|en|> y <|es|>.
async function detectLang(audio) {
  const { input_features } = await lid.processor(audio.length > 16000 * 8 ? audio.subarray(0, 16000 * 8) : audio);
  const decoder_input_ids = new Tensor('int64', BigInt64Array.from([BigInt(lid.sot)]), [1, 1]);
  const out = await lid.model({ input_features, decoder_input_ids });
  const vocab = out.logits.dims.at(-1);
  const data = out.logits.data;
  const base = data.length - vocab;
  return data[base + lid.ids.es] > data[base + lid.ids.en] ? 'es' : 'en';
}

async function run(m, audio) {
  const inputs = await m.processor(audio);
  const seconds = audio.length / 16000;
  const ids = await m.model.generate({
    ...inputs,
    // Moonshine produce unos 6,5 tokens por segundo de voz como mucho; así un bucle no se alarga.
    max_new_tokens: Math.min(200, Math.ceil(seconds * 6.5) + 10),
    repetition_penalty: 1.1,
  });
  return (m.tokenizer.batch_decode(ids, { skip_special_tokens: true })[0] || '').trim();
}

async function pickLang({ lang, segment, kind, audio }) {
  if (lang === 'en' || lang === 'es') return lang;
  if (segLang.has(segment)) return segLang.get(segment);
  // Con al menos 1 s de voz (o al cerrar la frase) se detecta el idioma una vez y se guarda para esa frase.
  // Antes de eso, el texto provisional usa el idioma de la frase anterior.
  if (lid && (kind === 'final' || audio.length >= 16000)) {
    const l = await detectLang(audio);
    segLang.set(segment, l);
    if (segLang.size > 50) segLang.delete(segLang.keys().next().value);
    lastLang = l;
    return l;
  }
  return lastLang;
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') {
      await load(msg);
    } else if (msg.type === 'transcribe') {
      const t0 = performance.now();
      let lang = await pickLang(msg);
      if (!asr[lang]) lang = asr.en ? 'en' : 'es';
      const text = await run(asr[lang], msg.audio);
      self.postMessage({ type: 'result', kind: msg.kind, segment: msg.segment, text, lang, ms: Math.round(performance.now() - t0), seconds: msg.audio.length / 16000 });
    }
  } catch (err) {
    self.postMessage({ type: 'error', kind: msg.kind, segment: msg.segment, message: String((err && err.message) || err) });
  }
};
