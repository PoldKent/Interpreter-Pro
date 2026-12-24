// Web Worker: reconocimiento de voz con Whisper (Transformers.js).
// Recibe trozos de audio a 16 kHz y devuelve el texto y el idioma (inglés o español).
// Frase final: dos motores en paralelo sobre el mismo codificador, uno forzado a inglés y otro a español;
// se conserva la versión más probable. Con un solo idioma elegido, lo que se diga en el otro se omite.

import { ui } from './i18n.js';
import {
  AutoTokenizer,
  AutoProcessor,
  AutoConfig,
  WhisperForConditionalGeneration,
  Tensor,
  env,
} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
import { meanLogProb, disposeOutputs, hasLetters, splitPoint } from './score.js';
import { installRobustFetch, downloadToCache, downloadInfo } from './download.js';

env.allowLocalModels = false;
// Las descargas de huggingface.co se reintentan y se reanudan si la conexión se corta (ver download.js).
installRobustFetch();

const MODELS = {
  tiny: 'onnx-community/whisper-tiny',
  base: 'onnx-community/whisper-base',
  small: 'onnx-community/whisper-small',
  turbo: 'onnx-community/whisper-large-v3-turbo',
};

let model = null;
let tokenizer = null;
let processor = null;
let langIds = null; // { en: id, es: id }
let sotId = null;

let hasF16 = false;
let gpuInfo = null; // { name, f16 } del adaptador WebGPU, para Información técnica

async function pickDevice(pref) {
  if (pref === 'wasm') return 'wasm';
  const hasGpu = typeof navigator !== 'undefined' && navigator.gpu;
  if (hasGpu) {
    try {
      // Algunos controladores antiguos tardan o no responden: se espera 3 s como máximo.
      const adapter = await Promise.race([navigator.gpu.requestAdapter(), new Promise((r) => setTimeout(() => r(null), 3000))]);
      // Un adaptador «de reserva» es la GPU emulada por la CPU: sería mucho más lento que WebAssembly.
      const fallback = adapter && (adapter.isFallbackAdapter || (adapter.info && adapter.info.isFallbackAdapter));
      if (adapter && !fallback) {
        hasF16 = adapter.features.has('shader-f16');
        const i = adapter.info || {};
        gpuInfo = { name: [i.vendor, i.architecture].filter(Boolean).join(' ') || i.description || '', f16: hasF16 };
        return 'webgpu';
      }
    } catch (e) { /* sin WebGPU */ }
  }
  if (pref === 'webgpu') self.postMessage({ type: 'warn', message: ui('WebGPU no está disponible en este navegador; se utilizará WebAssembly (CPU).') });
  return 'wasm';
}

// En GPU: codificador en fp16 (o fp32) y decodificador en q4. En CPU: todo en q8.
// El codificador de Whisper en fp16 sobre WebGPU puede dar texto basura ("." o "no no no…"),
// así que tiny, base y small van en fp32. Solo turbo usa fp16, porque en fp32 pesa ~2,5 GB.
function dtypeFor(modelKey, device) {
  const encoder = device === 'webgpu' && modelKey === 'turbo' && hasF16 ? 'fp16' : (device === 'webgpu' ? 'fp32' : 'q8');
  return device === 'webgpu'
    ? { encoder_model: encoder, decoder_model_merged: 'q4' }
    : { encoder_model: 'q8', decoder_model_merged: 'q8' };
}

// Solo descarga los archivos del modelo a la caché de Transformers.js, sin cargarlo (descarga en segundo plano
// después de un corte de la conexión). La próxima carga los lee de la caché.
const SUFFIX = { fp32: '', fp16: '_fp16', q8: '_quantized', q4: '_q4' };
async function download({ modelKey, devicePref }) {
  const id = MODELS[modelKey] || MODELS.base;
  const device = await pickDevice(devicePref);
  const dtype = dtypeFor(modelKey, device);
  // Archivos pequeños: configuración, tokenizador y preprocesador (Transformers.js los guarda en su caché).
  await AutoTokenizer.from_pretrained(id);
  await AutoProcessor.from_pretrained(id);
  // La pantalla de inicio muestra el progreso: primero cuánto falta (tamaños de la lista de archivos del modelo en
  // Hugging Face, si responde) y después lo descargado. Los archivos ya guardados cuentan como completos.
  const urls = await modelFiles(id, dtype);
  const st = await cacheState(urls).catch(() => ({ cached: false, missing: urls.length }));
  self.postMessage({ type: 'cache', cached: st.cached, missing: st.missing, files: urls.length });
  if (st.cached) return;
  const sizes = await fileSizes(id);
  const known = urls.map((u) => sizes[u.split('/').pop()] || 0);
  for (let i = 0; i < urls.length; i++) {
    const file = urls[i].split('/').pop();
    let total = known[i];
    const report = (loaded, t) => { total = t || total; self.postMessage({ type: 'progress', file, loaded, total, status: 'progress' }); };
    report(0, total);
    const fresh = await downloadToCache('transformers-cache', urls[i], report);
    if (!fresh) report(total, total);
  }
}

// Tamaño de cada archivo .onnx del modelo, según la lista de Hugging Face. Sin respuesta, {}: el total se conoce
// al empezar cada archivo.
async function fileSizes(id) {
  try {
    const r = await fetch(`${env.remoteHost.replace(/\/+$/, '')}/api/models/${id}/tree/main/onnx`);
    if (!r.ok) return {};
    const out = {};
    for (const f of await r.json()) out[String(f.path || '').split('/').pop()] = (f.lfs && f.lfs.size) || f.size || 0;
    return out;
  } catch (e) { return {}; }
}

// Archivos .onnx que necesita el modelo en este equipo (con sus partes de datos externos, si las tiene).
async function modelFiles(id, dtype) {
  const config = await AutoConfig.from_pretrained(id);
  const ext = (config['transformers.js_config'] || {}).use_external_data_format;
  const base = `${env.remoteHost.replace(/\/+$/, '')}/${id}/resolve/main/onnx/`;
  const urls = [];
  for (const [name, dt] of Object.entries(dtype)) {
    const file = `${name}${SUFFIX[dt]}.onnx`;
    urls.push(base + file);
    const chunks = +(ext && typeof ext === 'object' ? (ext[file] ?? ext[name] ?? false) : (ext || false));
    for (let i = 0; i < chunks; i++) urls.push(`${base}${file}_data${i ? '_' + i : ''}`);
  }
  return urls;
}

// Comprueba qué archivos del modelo ya están guardados en este equipo (caché del navegador), sin leerlos.
// Los modelos se descargan una sola vez: las siguientes veces se leen del disco. Antes, la lectura desde la caché
// mostraba el mismo mensaje que la descarga («descargando… solo la primera vez») y parecía que se descargaba
// de nuevo en cada Empezar.
async function cacheState(urls) {
  let cache = null;
  try { cache = await caches.open('transformers-cache'); } catch (e) { return { cached: false, missing: urls.length, urls }; }
  const missing = [];
  for (const u of urls) { if (!(await cache.match(u))) missing.push(u); }
  return { cached: !missing.length, missing: missing.length, urls };
}

// Copias guardadas dañadas (por ejemplo, una escritura cortada al apagar el equipo): se borran para que la
// próxima carga las descargue de nuevo.
async function dropCached(urls) {
  try { const cache = await caches.open('transformers-cache'); for (const u of urls) await cache.delete(u); } catch (e) { /* */ }
}

async function load({ modelKey, devicePref }) {
  const id = MODELS[modelKey] || MODELS.base;
  const device = await pickDevice(devicePref);
  // large-v3-turbo en fp32 pesa ~2,5 GB, así que en GPU solo se usa en fp16.
  if (device === 'webgpu' && modelKey === 'turbo' && !hasF16) {
    self.postMessage({ type: 'warn', message: ui('La tarjeta gráfica no admite fp16; el modelo large-v3-turbo será muy exigente. Se recomienda la opción «Alta».') });
  }
  if (device === 'wasm' && modelKey === 'turbo') {
    self.postMessage({ type: 'warn', message: ui('Sin tarjeta gráfica, el modelo large-v3-turbo será muy lento. En CPU se recomiendan las opciones «Básica» o «Media».') });
  }
  const dtype = dtypeFor(modelKey, device);

  const progress_callback = (p) => {
    if (p.status === 'progress' || p.status === 'initiate' || p.status === 'done') {
      self.postMessage({ type: 'progress', file: p.file, loaded: p.loaded || 0, total: p.total || 0, status: p.status });
    }
  };

  // ¿Ya está descargado? La página lo indica: «cargando el modelo guardado en este equipo» o «descargando».
  let files = [];
  try {
    files = await modelFiles(id, dtype);
    const st = await cacheState(files);
    self.postMessage({ type: 'cache', cached: st.cached, missing: st.missing, files: files.length });
  } catch (e) { /* sin caché o sin conexión: la carga lo dirá */ }

  tokenizer = await AutoTokenizer.from_pretrained(id, { progress_callback });
  processor = await AutoProcessor.from_pretrained(id, { progress_callback });
  try {
    model = await WhisperForConditionalGeneration.from_pretrained(id, { dtype, device, progress_callback });
  } catch (err) {
    // Un error que no es de descarga con los archivos ya guardados puede ser una copia dañada: se borra y se
    // descarga de nuevo una sola vez.
    // Los fallos de la tarjeta gráfica (memoria, dispositivo) no son de la copia: no se vuelve a descargar 1,3 GB.
    const gpuFail = /memory|alloc|device|adapter|webgpu|buffer|^\D{0,8}\d+$/i.test(String((err && err.message) || err));
    if (downloadInfo(err).download || gpuFail || !files.length) throw err;
    self.postMessage({ type: 'warn-quiet', message: 'Copia guardada del modelo dañada; se descarga de nuevo: ' + String(err && err.message || err) });
    await dropCached(files);
    self.postMessage({ type: 'cache', cached: false, missing: files.length, files: files.length });
    model = await WhisperForConditionalGeneration.from_pretrained(id, { dtype, device, progress_callback });
  }
  // Después de la primera descarga, se comprueba que el modelo quedó guardado (si el disco está lleno, el navegador
  // no lo guarda y se descargaría en cada sesión).
  if (files.length) {
    try {
      const st = await cacheState(files);
      self.postMessage({ type: 'stored', ok: st.cached, missing: st.missing });
    } catch (e) { /* */ }
  }

  const gc = model.generation_config;
  sotId = gc.decoder_start_token_id;
  langIds = { en: gc.lang_to_id['<|en|>'], es: gc.lang_to_id['<|es|>'] };

  // Calentamiento: la primera ejecución compila los kernels y tarda más. Se calientan los dos caminos que usa una
  // frase real: con el idioma fijado y con detección de idioma («auto»). Antes solo se calentaba el primero y la
  // prueba de velocidad incluía la compilación del segundo, así que una tarjeta gráfica potente podía salir «lenta».
  self.postMessage({ type: 'status', message: ui('Preparando el modelo…') });
  await transcribe({ audio: new Float32Array(16000), lang: 'en', kind: 'live' });
  await transcribe({ audio: new Float32Array(16000), lang: 'auto', kind: 'live' });
  await speedTest();
  // Prueba de velocidad: una frase de 3 s ya con los kernels listos (detección de idioma y transcripción, como
  // una frase real). Su duración, sobre todo la del codificador (que siempre procesa 30 s), es casi la de cada
  // corrección; la aplicación la usa para decidir si la tarjeta gráfica es lo bastante rápida. Se hace dos veces y
  // vale la más rápida: un pico pasajero del equipo no descarta la tarjeta gráfica.
  const a = await speedTest(), b = await speedTest();
  const best = a.ms <= b.ms ? a : b;
  const warmMs = best.ms, warmParts = best.parts;

  self.postMessage({ type: 'ready', device, model: modelKey, warmMs, warmParts, gpu: device === 'webgpu' ? gpuInfo : null });
}

// Una frase de prueba de 3 s, como en una corrección real (con la pista de idioma de Kroko, como casi todas).
// Devuelve { ms, parts }: el total y el desglose (preparación del audio, codificador, idioma, texto).
// El audio es un tono suave con ruido, no silencio: con silencio absoluto Whisper puede repetir tokens hasta el
// límite y la prueba mide un caso que nunca ocurre.
const TEST_AUDIO = (() => {
  const a = new Float32Array(48000);
  let seed = 7;
  for (let i = 0; i < a.length; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    a[i] = 0.02 * Math.sin(2 * Math.PI * 220 * i / 16000) + 0.005 * (seed / 2147483648 - 0.5);
  }
  return a;
})();
async function speedTest() {
  const parts = {};
  const t0 = performance.now();
  await transcribeOnce(TEST_AUDIO.slice(), 'auto', 'live', 'en', parts);
  return { ms: Math.round(performance.now() - t0), parts };
}

// Detecta inglés o español mirando solo esos dos tokens de idioma en el primer paso del decodificador.
async function detectLang(encoder_outputs, input_features) {
  const decoder_input_ids = new Tensor('int64', BigInt64Array.from([BigInt(sotId)]), [1, 1]);
  const out = await model({ input_features, encoder_outputs, decoder_input_ids });
  const logits = out.logits; // [1, 1, vocab]
  const vocab = logits.dims.at(-1);
  const data = logits.data;
  const base = data.length - vocab;
  const margin = data[base + langIds.en] - data[base + langIds.es]; // > 0 inglés
  // Libera la caché de este paso (en GPU no se libera sola).
  for (const [k, t] of Object.entries(out)) {
    if (k !== 'logits' && t && typeof t.dispose === 'function') t.dispose();
  }
  return { lang: margin >= 0 ? 'en' : 'es', margin };
}

async function decode(input_features, encoder_outputs, language, seconds, withScore) {
  const ids = await model.generate({
    inputs: input_features,
    encoder_outputs,
    language,
    task: 'transcribe',
    // Unos 5 tokens por segundo de voz son de sobra; así un bucle de repeticiones no se alarga.
    max_new_tokens: Math.min(200, Math.ceil(seconds * 7) + 10),
    repetition_penalty: 1.1,
  });
  const text = (tokenizer.batch_decode(ids, { skip_special_tokens: true })[0] || '').trim();
  if (!withScore) return { text, lang: language, score: 0 };
  const seq = Array.from(ids.data, Number);
  // Se puntúan solo los tokens de texto, después de <|startoftranscript|><|idioma|><|transcribe|><|notimestamps|>.
  const nts = model.generation_config.no_timestamps_token_id;
  const k = seq.indexOf(nts);
  const from = k >= 0 ? k + 1 : Math.min(4, seq.length);
  const pass = await model({ input_features, encoder_outputs, decoder_input_ids: new Tensor('int64', BigInt64Array.from(seq.map(BigInt)), [1, seq.length]) });
  const score = meanLogProb(pass.logits, seq, from);
  disposeOutputs(pass);
  return { text, lang: language, score };
}

async function transcribe({ audio, lang, kind, hint }) {
  const r = await transcribeOnce(audio, lang, kind, hint, null, kind === 'final' && lang === 'auto');
  if (kind !== 'final') return r;
  // Frase con los dos idiomas sin pausa: poco texto para su duración. Se corta en la pausa interna más
  // larga y cada parte se transcribe con su propio idioma detectado.
  let out = r;
  const seconds = audio.length / 16000;
  if (lang === 'auto' && seconds >= 3 && hasLetters(r.text) && r.text.length / seconds < 11) {
    const at = splitPoint(audio);
    if (at >= 16000 && audio.length - at >= 16000) {
      const a = await transcribeOnce(audio.slice(0, at), lang, kind);
      const b = await transcribeOnce(audio.slice(at), lang, kind);
      if (a.lang !== b.lang && hasLetters(a.text) && hasLetters(b.text)) out = { ...a, parts: [a, b] };
    }
  }
  // Con un solo idioma elegido, lo que se diga en el otro se omite.
  if (lang === 'en' || lang === 'es') {
    if (out.parts) { const keep = out.parts.find((p) => p.lang === lang); return keep ? { text: keep.text, lang } : { text: '', lang: out.lang }; }
    if (out.lang !== lang) return { text: '', lang: out.lang };
  }
  return out;
}

// El idioma lo decide la detección de idioma de Whisper (solo entre inglés y español). No se transcribe
// con los dos idiomas para quedarse con el más probable: un modelo grande como large-v3-turbo, obligado a
// escribir en inglés una frase en español, la traduce con mucha seguridad, y el español nunca ganaba.
// hint: idioma que el motor en vivo (Kroko) ya mostró para esta frase. Si la detección de Whisper no coincide,
// se sigue la pista: Kroko reconoce el idioma de forma fiable y Whisper, en algunas tarjetas gráficas, no.
// t (opcional): se rellena con los milisegundos de cada paso, para el desglose de la prueba de velocidad.
// checkHint: comprobar una pista de español (solo en la corrección de una frase entera; un tramo suelto es muy corto).
const HEARD_EN = 3; // medido con 38 frases en inglés con acento: 36 pasan de 3; en 76 en español, ninguna pasa de 0,5
async function transcribeOnce(audio, lang, kind, hint, t, checkHint = false) {
  let t0 = performance.now();
  const lap = (k) => { if (t) { const now = performance.now(); t[k] = Math.round(now - t0); t0 = now; } };
  const inputs = await processor(audio);
  const input_features = inputs.input_features;
  lap('audio');
  // El codificador se ejecuta una sola vez y se reutiliza para detectar el idioma y transcribir.
  const prepared = await model._prepare_encoder_decoder_kwargs_for_generation({
    inputs_tensor: input_features,
    model_inputs: { input_features },
    model_input_name: 'input_features',
    generation_config: model.generation_config,
  });
  const encoder_outputs = prepared.encoder_outputs;
  // Los datos del codificador se leen para que su tiempo no se cuente en el paso siguiente (en la GPU, las
  // operaciones se encolan y terminan al leer un resultado).
  if (t) { try { await encoder_outputs.ort_tensor?.getData?.(); } catch (e) { /* ya en la CPU */ } }
  lap('codificador');
  // Con la pista de Kroko no se detecta el idioma, salvo en una frase entera marcada como español: el inglés con acento
  // hispano a veces llega con esa pista y Whisper, obligado a escribir en español, lo traduce («Thank you for calling»
  // → «Gracias por llamar»). Si Whisper oye inglés con claridad (HEARD_EN), se transcribe en inglés, y main.js decide
  // con las dos versiones (chooseFinal).
  let language = hint;
  if (hint !== 'en' && hint !== 'es') language = (await detectLang(encoder_outputs, input_features)).lang;
  else if (hint === 'es' && checkHint && (await detectLang(encoder_outputs, input_features)).margin >= HEARD_EN) language = 'en';
  lap('idioma');
  // Con un solo idioma elegido, lo que esté en el otro no se transcribe.
  if ((lang === 'en' || lang === 'es') && language !== lang) return { text: '', lang: language, score: 0 };
  const r = await decode(input_features, encoder_outputs, language, audio.length / 16000, false);
  lap('texto');
  return r;
}

// Tramo más corto que se envía a Whisper (0,3 s): con menos, inventa texto.
const MIN_PIECE = 4800;

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') {
      await load(msg);
    } else if (msg.type === 'bench') {
      // La aplicación repite la prueba de velocidad antes de descartar la tarjeta gráfica (ver main.js).
      if (!model) { self.postMessage({ type: 'bench', ms: null }); return; }
      const r = await speedTest();
      self.postMessage({ type: 'bench', ms: r.ms, parts: r.parts });
    } else if (msg.type === 'download') {
      await download(msg);
      self.postMessage({ type: 'downloaded' });
    } else if (msg.type === 'transcribe' && msg.kind === 'parts') {
      // Frase con dos idiomas: cada tramo (cortado donde Kroko vio el cambio de idioma) se transcribe con su idioma.
      if (!model) return;
      const t0 = performance.now();
      const parts = [];
      for (const p of msg.pieces) {
        const a = msg.audio.slice(p.from, p.to);
        const r = a.length >= MIN_PIECE ? await transcribeOnce(a, 'auto', 'final', p.lang) : { text: '' };
        parts.push({ text: r.text || '', lang: p.lang });
      }
      self.postMessage({ type: 'result', id: msg.id, kind: 'parts', segment: msg.segment, text: parts.map((p) => p.text).join(' '), lang: parts[0] ? parts[0].lang : '', parts, ms: Math.round(performance.now() - t0), seconds: msg.audio.length / 16000 });
    } else if (msg.type === 'transcribe') {
      if (!model) return;
      const t0 = performance.now();
      const r = await transcribe(msg);
      self.postMessage({ type: 'result', id: msg.id, kind: msg.kind, segment: msg.segment, text: r.text, lang: r.lang, parts: r.parts ? r.parts.map((p) => ({ text: p.text, lang: p.lang })) : undefined, ms: Math.round(performance.now() - t0), seconds: msg.audio.length / 16000 });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, kind: msg.kind, segment: msg.segment, message: String(err && err.message || err), ...downloadInfo(err) });
  }
};
