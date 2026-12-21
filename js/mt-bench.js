// Prueba de traductores (prueba-traduccion.html): compara, en el equipo de la persona, la precisión y la velocidad de
// varios traductores con frases de llamadas reales (js/mt-bench-data.js). Precisión = chrF contra la referencia
// (0-100, más es mejor). Velocidad = mediana y p90 por frase, ya cargado el modelo.

import { MT_SENTENCES } from './mt-bench-data.js';
import { LocalMT } from './local-mt.js';

const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

export const CANDIDATES = [
  { id: 'firefox', name: 'Firefox Translations (el actual)', note: 'Libre (MPL-2.0) · procesador · 50 MB', kind: 'firefox', def: true },
  { id: 'opus', name: 'Opus-MT de la Universidad de Helsinki', note: 'Libre (CC-BY 4.0) · tarjeta gráfica · unos 600 MB', kind: 'marian', models: { en: 'onnx-community/opus-mt-en-es', es: 'onnx-community/opus-mt-es-en' }, def: true },
  { id: 'qwen3-1.7b', name: 'Qwen3 1.7B con contexto', note: 'Libre (Apache 2.0) · tarjeta gráfica · unos 1,3 GB', kind: 'llm', ids: ['onnx-community/Qwen3-1.7B-ONNX'], def: true },
  { id: 'smollm3', name: 'SmolLM3 3B con contexto', note: 'Libre (Apache 2.0) · tarjeta gráfica · unos 2 GB', kind: 'llm', ids: ['HuggingFaceTB/SmolLM3-3B-ONNX', 'onnx-community/SmolLM3-3B-ONNX'], noThink: '/no_think', def: true },
  { id: 'qwen3-4b', name: 'Qwen3 4B con contexto', note: 'Libre (Apache 2.0) · tarjeta gráfica · unos 2,8 GB', kind: 'llm', ids: ['onnx-community/Qwen3-4B-ONNX', 'webgpu/Qwen3-4B-ONNX'], def: true },
  { id: 'chrome', name: 'Traductor integrado de Chrome (de Google)', note: 'NO libre, como referencia · sin conexión · solo Chrome 138+', kind: 'chrome', def: true },
];

// ---------- chrF (caracteres, n = 1..6, beta = 2), como sacrebleu sin espacios ----------
function ngrams(s, n) {
  const m = new Map();
  for (let i = 0; i + n <= s.length; i++) { const g = s.slice(i, i + n); m.set(g, (m.get(g) || 0) + 1); }
  return m;
}
export function chrf(hyp, ref) {
  const h = (hyp || '').replace(/\s+/g, ''), r = (ref || '').replace(/\s+/g, '');
  let p = 0, rc = 0, cnt = 0;
  for (let n = 1; n <= 6; n++) {
    const a = ngrams(h, n), b = ngrams(r, n);
    let match = 0, ta = 0, tb = 0;
    for (const v of a.values()) ta += v;
    for (const v of b.values()) tb += v;
    for (const [g, v] of a) match += Math.min(v, b.get(g) || 0);
    if (!ta && !tb) continue;
    p += ta ? match / ta : 0; rc += tb ? match / tb : 0; cnt++;
  }
  if (!cnt) return 0;
  p /= cnt; rc /= cnt;
  const beta2 = 4;
  return p + rc ? (100 * (1 + beta2) * p * rc) / (beta2 * p + rc) : 0;
}

const quantile = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };

function prompts(lang, ctx, text, noThink) {
  if (lang === 'en') {
    return [
      { role: 'system', content: `${noThink ? noThink + '\n' : ''}Eres intérprete profesional en llamadas telefónicas y consultas médicas. Traduce del inglés al español de Latinoamérica. Trata de «usted» a la otra persona. Conserva nombres propios y marcas. Responde solo con la traducción de la frase indicada, sin comillas ni explicaciones.` },
      { role: 'user', content: `${ctx ? `Contexto de la conversación (no lo traduzcas):\n${ctx}\n\n` : ''}Frase a traducir:\n${text}` },
    ];
  }
  return [
    { role: 'system', content: `${noThink ? noThink + '\n' : ''}You are a professional interpreter for phone calls and medical appointments. Translate from Spanish into natural American English. Keep names and brands. Reply only with the translation of the given sentence, without quotes or explanations.` },
    { role: 'user', content: `${ctx ? `Conversation context (do not translate it):\n${ctx}\n\n` : ''}Sentence to translate:\n${text}` },
  ];
}

const clean = (t) => (t || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^\s*(Traducción|Translation)\s*:\s*/i, '').replace(/^["«“]|["»”]$/g, '').trim().split('\n').filter(Boolean)[0] || '';

// El traductor de Chrome solo puede descargarse justo después de un clic: se pide al pulsar «Empezar la prueba».
let chromeReady = null;
let chromeProgress = () => {};
export function primeChrome() {
  if (chromeReady) return chromeReady;
  if (!('Translator' in self)) { chromeReady = Promise.reject(new Error('Este navegador no tiene el traductor integrado (necesita Chrome 138 o posterior en el ordenador).')); chromeReady.catch(() => {}); return chromeReady; }
  const mon = (m) => m.addEventListener('downloadprogress', (e) => chromeProgress(`descargando ${Math.round(e.loaded * 100)} %`));
  chromeReady = Promise.all([
    self.Translator.create({ sourceLanguage: 'en', targetLanguage: 'es', monitor: mon }),
    self.Translator.create({ sourceLanguage: 'es', targetLanguage: 'en', monitor: mon }),
  ]).then(([en, es]) => ({ en, es }));
  chromeReady.catch(() => {});
  return chromeReady;
}

// Crea el traductor de un candidato. onProgress(texto) para mostrar la descarga.
async function makeEngine(c, onProgress) {
  if (c.kind === 'firefox') {
    const mt = new LocalMT((s) => { if (s.state === 'loading') onProgress(`descargando ${s.pct} %`); });
    await mt.translate('Hello.', 'en', 'es'); await mt.translate('Hola.', 'es', 'en');
    return { device: 'procesador', translate: (s) => mt.translate(s.text, s.lang, s.lang === 'en' ? 'es' : 'en') };
  }
  if (c.kind === 'chrome') {
    if (!chromeReady) primeChrome();
    chromeProgress = onProgress;
    const t = await chromeReady;
    return { device: 'Chrome', translate: (s) => t[s.lang].translate(s.text) };
  }
  const T = await import(TJS);
  T.env.allowLocalModels = false;
  const gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
  const files = new Map();
  const progress_callback = (p) => {
    if (p.status === 'progress' && p.total) { files.set(p.file, [p.loaded, p.total]); let a = 0, b = 0; for (const [x, y] of files.values()) { a += x; b += y; } onProgress(`descargando ${Math.round((a / b) * 100)} % de ${Math.round(b / 1e6)} MB`); }
  };
  if (c.kind === 'marian') {
    const make = (id) => T.pipeline('translation', id, { device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? 'fp32' : 'q8', progress_callback });
    const p = { en: await make(c.models.en), es: await make(c.models.es) };
    return { device: gpu ? 'tarjeta gráfica' : 'procesador', translate: async (s) => (await p[s.lang](s.text, { max_new_tokens: 256 }))[0].translation_text };
  }
  if (!gpu) throw new Error('Este modelo necesita una tarjeta gráfica con WebGPU.');
  let lastErr = null;
  for (const id of c.ids) {
    try {
      const tok = await T.AutoTokenizer.from_pretrained(id, { progress_callback });
      const model = await T.AutoModelForCausalLM.from_pretrained(id, { dtype: 'q4f16', device: 'webgpu', progress_callback });
      return {
        device: 'tarjeta gráfica', id,
        translate: async (s, ctx) => {
          const inputs = tok.apply_chat_template(prompts(s.lang, ctx, s.text, c.noThink), { add_generation_prompt: true, return_dict: true, enable_thinking: false });
          const n = inputs.input_ids.dims[1];
          const out = await model.generate({ ...inputs, max_new_tokens: Math.min(200, 24 + s.text.length), do_sample: false });
          return clean(tok.batch_decode(out.slice(null, [n, null]), { skip_special_tokens: true })[0]);
        },
      };
    } catch (e) { lastErr = e; console.warn(id, e); }
  }
  throw lastErr || new Error('No se pudo cargar el modelo');
}

// Ejecuta un candidato con todas las frases. onRow(i, salida, ms) por frase.
export async function runCandidate(c, { onProgress, onRow }) {
  const t0 = performance.now();
  // Si la carga pasa 3 minutos sin ningún avance, se da por fallida y se sigue con el siguiente traductor.
  let last = Date.now();
  const tick = (t) => { last = Date.now(); onProgress(t); };
  let timer;
  const stall = new Promise((_, reject) => { timer = setInterval(() => { if (Date.now() - last > 180000) reject(new Error('la carga se detuvo (3 minutos sin avance)')); }, 5000); });
  let eng;
  try { eng = await Promise.race([makeEngine(c, tick), stall]); } finally { clearInterval(timer); }
  const loadMs = performance.now() - t0;
  onProgress('calentando');
  await eng.translate({ lang: 'en', text: 'Good morning.' }, '');
  const rows = [];
  for (let i = 0; i < MT_SENTENCES.length; i++) {
    const s = MT_SENTENCES[i];
    const ctx = MT_SENTENCES.slice(Math.max(0, i - 2), i).map((x) => x.text).join('\n');
    onProgress(`frase ${i + 1} de ${MT_SENTENCES.length}`);
    const a = performance.now();
    let out = '';
    try { out = String(await eng.translate(s, ctx) || '').trim(); } catch (e) { out = `[error: ${e.message}]`; }
    const ms = performance.now() - a;
    const score = chrf(out, s.ref);
    rows.push({ i, lang: s.lang, out, ms: Math.round(ms), chrf: Math.round(score * 10) / 10 });
    onRow(i, out, ms, score);
  }
  const by = (l) => rows.filter((r) => r.lang === l);
  const avg = (xs) => xs.reduce((n, r) => n + r.chrf, 0) / (xs.length || 1);
  return {
    id: c.id, name: c.name, device: eng.device, model: eng.id || '', loadS: Math.round(loadMs / 100) / 10,
    chrf: Math.round(avg(rows) * 10) / 10, chrfEnEs: Math.round(avg(by('en')) * 10) / 10, chrfEsEn: Math.round(avg(by('es')) * 10) / 10,
    msMedian: Math.round(quantile(rows.map((r) => r.ms), 0.5)), msP90: Math.round(quantile(rows.map((r) => r.ms), 0.9)),
    rows,
  };
}
