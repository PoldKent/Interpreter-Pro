// Prueba de traductores (prueba-traduccion.html): compara, en el equipo de la persona, la precisión y la velocidad de
// varios traductores con frases de llamadas reales (js/mt-bench-data.js). Precisión = chrF contra la referencia
// (0-100, más es mejor). Velocidad = mediana y p90 por frase, ya cargado el modelo.

import { MT_SENTENCES } from './mt-bench-data.js';
import { LocalMT } from './local-mt.js';

// Modo «mixto» (el mejor de la prueba anterior): inglés → español = Firefox traduce y el modelo corrige;
// español → inglés = el modelo traduce directamente con el contexto.
export const CANDIDATES = [
  { id: 'firefox', name: 'Firefox Translations (el actual)', note: 'Libre (MPL-2.0) · procesador · 50 MB', kind: 'firefox', def: true },
  { id: 'chrome', name: 'Traductor integrado de Chrome (de Google)', note: 'NO libre, como referencia · sin conexión · solo Chrome 138+', kind: 'chrome', def: true },
  { id: 'mix-qwen3-4b', name: 'Qwen3 4B, modo mixto', note: 'Libre (Apache 2.0) · tarjeta gráfica · 2,8 GB (ya descargado) · EN → ES: corrige a Firefox; ES → EN: traduce', kind: 'llm', postedit: 'en', ids: ['onnx-community/Qwen3-4B-ONNX'], dtypes: ['q4f16'], def: true },
  { id: 'mix-phi4-mini', name: 'Phi-4 mini (Microsoft), modo mixto', note: 'Libre (MIT) · tarjeta gráfica · descarga de 3,4 GB', kind: 'llm', postedit: 'en', ids: ['onnx-community/Phi-4-mini-instruct-web-q4f16'], dtypes: ['q4f16'], def: true },
  { id: 'mix-granite-micro', name: 'Granite 4.0 micro 3B (IBM), modo mixto', note: 'Libre (Apache 2.0) · tarjeta gráfica · descarga de unos 2 GB', kind: 'llm', postedit: 'en', ids: ['onnx-community/granite-4.0-micro-ONNX-web'], dtypes: ['q4f16'], def: true },
  { id: 'ff+qwen3-4b', name: 'Firefox + corrección de Qwen3 4B (los dos sentidos)', note: 'Libre · en la prueba anterior: 71,7', kind: 'llm', postedit: 'all', ids: ['onnx-community/Qwen3-4B-ONNX'], dtypes: ['q4f16'] },
  { id: 'qwen3-4b', name: 'Qwen3 4B traduciendo solo', note: 'Libre · en la prueba anterior: 68,4 (74,0 en ES → EN)', kind: 'llm', ids: ['onnx-community/Qwen3-4B-ONNX'], dtypes: ['q4f16'] },
  { id: 'opus', name: 'Opus-MT de la Universidad de Helsinki', note: 'Libre (CC-BY 4.0) · procesador · en una prueba anterior: 65,6', kind: 'marian', models: { en: 'onnx-community/opus-mt-en-es', es: 'onnx-community/opus-mt-es-en' } },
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

// ---------- Traductor integrado de Chrome ----------
// Chrome solo deja descargar sus modelos de traducción justo después de un clic, y en la primera prueba no aceptó
// pedir los dos sentidos con el mismo clic. Por eso la página tiene un botón propio, «Preparar el traductor de
// Chrome»: cada pulsación pide UN sentido que aún no esté listo. Cuando los dos dicen «available», la prueba los
// crea sin clic.
const CHROME_DIRS = [['en', 'es'], ['es', 'en']];
const chromeTr = {};
export async function chromeState() {
  if (!('Translator' in self)) return { ok: false, text: 'Este navegador no tiene el traductor integrado (necesita Chrome 138 o posterior en el ordenador).' };
  const st = {};
  for (const [a, b] of CHROME_DIRS) {
    // availability() a veces no responde (por ejemplo, sin el componente de traducción): máximo 8 s.
    try { st[a] = chromeTr[a] ? 'available' : await Promise.race([self.Translator.availability({ sourceLanguage: a, targetLanguage: b }), new Promise((r) => setTimeout(() => r('sin respuesta'), 8000))]); } catch (e) { st[a] = 'error'; }
  }
  const name = { available: 'listo', downloadable: 'sin descargar', downloading: 'descargando', unavailable: 'no disponible', error: 'error', 'sin respuesta': 'Chrome no responde' };
  return { ok: st.en === 'available' && st.es === 'available', st, text: `Inglés → español: ${name[st.en] || st.en}. Español → inglés: ${name[st.es] || st.es}.` };
}
// Llamar directamente desde el manejador del clic, sin ningún await antes.
export function prepareChrome(onProgress = () => {}) {
  if (!('Translator' in self)) return Promise.reject(new Error('Este navegador no tiene el traductor integrado.'));
  const next = CHROME_DIRS.find(([a]) => !chromeTr[a]);
  if (!next) return Promise.resolve();
  const [a, b] = next;
  return self.Translator.create({
    sourceLanguage: a, targetLanguage: b,
    monitor: (m) => m.addEventListener('downloadprogress', (e) => onProgress(`${a.toUpperCase()} → ${b.toUpperCase()}: descargando ${Math.round(e.loaded * 100)} %`)),
  }).then((t) => { chromeTr[a] = t; });
}

// ---------- Modelos de Transformers.js, cada intento en un worker nuevo ----------
// Intentos en orden; se usa el primero que carga. El motivo de cada fallo se guarda en el resultado.
function attempts(c, gpu) {
  const out = [];
  if (c.kind === 'marian') {
    if (gpu) out.push({ device: 'webgpu', dtype: 'fp32' });
    out.push({ device: 'wasm', dtype: 'fp32' }, { device: 'wasm', dtype: 'q8' });
    return out;
  }
  if (!gpu) return out;
  for (const id of c.ids) for (const dtype of c.dtypes || ['q4f16', 'q4', 'fp16']) out.push({ id, device: 'webgpu', dtype });
  return out;
}

class WorkerEngine {
  constructor(c, a) { this.c = c; this.a = a; this.w = null; this.n = 0; this.wait = new Map(); }
  load(onTick) {
    this.w = new Worker(new URL('./mt-bench-worker.js', import.meta.url), { type: 'module' });
    return new Promise((resolve, reject) => {
      this.w.onerror = (e) => reject(new Error(e.message || 'el worker se cerró'));
      this.w.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === 'tick') onTick(m.text);
        else if (m.type === 'ready') resolve();
        else if (m.type === 'error') reject(new Error(m.message));
        else if (m.type === 'out') { const f = this.wait.get(m.n); this.wait.delete(m.n); if (f) f(m); }
      };
      this.w.postMessage({ type: 'load', kind: this.c.kind, models: this.c.models, noThink: this.c.noThink, ...this.a });
    });
  }
  translate(s, ctx, draft) {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      this.wait.set(n, (m) => (m.error ? reject(new Error(m.error)) : resolve(m.text)));
      this.w.postMessage({ type: 'tr', n, s, ctx, draft });
    });
  }
  close() { if (this.w) this.w.terminate(); this.w = null; }
}

let firefoxShared = null;
async function firefoxEngine(onProgress) {
  if (!firefoxShared) {
    const mt = new LocalMT((st) => { if (st.state === 'loading') onProgress(`descargando ${st.pct} %`); });
    firefoxShared = (async () => {
      await mt.translate('Hello.', 'en', 'es'); await mt.translate('Hola.', 'es', 'en');
      return { device: 'procesador', translate: (s) => mt.translate(s.text, s.lang, s.lang === 'en' ? 'es' : 'en') };
    })();
    firefoxShared.catch(() => { firefoxShared = null; });
  }
  return firefoxShared;
}

const REFUSAL = /\b(I'm sorry|I am sorry|I can't|I cannot|I don't have|as an AI|Lo siento|no puedo)\b/i;
export function plausible(fix, src, draft) {
  if (!fix || (REFUSAL.test(fix) && !REFUSAL.test(src))) return false;
  const r = fix.length / Math.max(1, draft.length);
  return r > 0.5 && r < 1.8;
}

// Crea el traductor de un candidato. onProgress(texto) para mostrar la descarga; tries recibe cada fallo.
async function makeEngine(c, onProgress, tries) {
  if (c.kind === 'firefox') return firefoxEngine(onProgress);
  if (c.kind === 'chrome') {
    const st = await chromeState();
    if (!st.ok) throw new Error(`antes pulse «Preparar el traductor de Chrome» hasta que los dos sentidos digan «listo» (${st.text})`);
    for (const [a, b] of CHROME_DIRS) if (!chromeTr[a]) chromeTr[a] = await self.Translator.create({ sourceLanguage: a, targetLanguage: b });
    return { device: 'Chrome', translate: (s) => chromeTr[s.lang].translate(s.text) };
  }
  const gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
  const list = attempts(c, gpu);
  if (!list.length) throw new Error('Este modelo necesita una tarjeta gráfica con WebGPU.');
  for (const a of list) {
    const label = `${a.id ? a.id.split('/')[0] + ' · ' : ''}${a.device === 'webgpu' ? 'tarjeta gráfica' : 'procesador'} ${a.dtype}`;
    onProgress(`probando ${label}`);
    const eng = new WorkerEngine(c, a);
    tries.loading = eng; // para cerrarlo si la carga se queda parada
    try {
      await eng.load((t) => onProgress(t ? `${label}: ${t}` : null));
      if (!c.postedit) return { device: label, id: a.id || '', dtype: a.dtype, translate: (s, ctx) => eng.translate(s, ctx), close: () => eng.close() };
      // Revisión: Firefox da el borrador y el modelo de lenguaje lo corrige. Si la corrección no parece una
      // traducción (vacía, una respuesta, mucho más larga o corta), se queda el borrador, como haría la aplicación.
      onProgress('cargando Firefox Translations');
      const mt = await firefoxEngine(onProgress);
      return {
        device: `Firefox + ${label}`, id: a.id || '', dtype: a.dtype, close: () => eng.close(),
        translate: async (s, ctx) => {
          if (c.postedit === 'en' && s.lang !== 'en') return eng.translate(s, ctx);
          const draft = await mt.translate(s);
          let fix = '';
          try { fix = String(await eng.translate(s, ctx, draft) || '').trim(); } catch (e) { return draft; }
          return plausible(fix, s.text, draft) ? fix : draft;
        },
      };
    } catch (e) {
      eng.close();
      tries.push(`${label}: ${e.message}`);
      console.warn(c.id, label, e);
    }
  }
  throw new Error(tries.join(' | '));
}

// Ejecuta un candidato con todas las frases. onRow(i, salida, ms) por frase.
export async function runCandidate(c, { onProgress, onRow }) {
  const t0 = performance.now();
  // Si la carga pasa 10 minutos sin ningún avance (ni bytes descargados ni pasos), se da por fallida.
  let last = Date.now();
  const tick = (t) => { last = Date.now(); if (t) onProgress(t); };
  let timer;
  const stall = new Promise((_, reject) => { timer = setInterval(() => { if (Date.now() - last > 600000) reject(new Error('la carga se detuvo (10 minutos sin avance)')); }, 5000); });
  const tries = [];
  let eng, loadMs = 0;
  const rows = [];
  try { eng = await Promise.race([makeEngine(c, tick, tries), stall]); } catch (e) { if (tries.loading) tries.loading.close(); throw e; } finally { clearInterval(timer); }
  try {
  loadMs = performance.now() - t0;
  onProgress('calentando');
  await eng.translate({ lang: 'en', text: 'Good morning.' }, '');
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
  } finally { if (eng.close) eng.close(); }
  const by = (l) => rows.filter((r) => r.lang === l);
  const avg = (xs) => xs.reduce((n, r) => n + r.chrf, 0) / (xs.length || 1);
  return {
    id: c.id, name: c.name, device: eng.device, model: eng.id || '', dtype: eng.dtype || '', intentosFallidos: [...tries], loadS: Math.round(loadMs / 100) / 10,
    chrf: Math.round(avg(rows) * 10) / 10, chrfEnEs: Math.round(avg(by('en')) * 10) / 10, chrfEsEn: Math.round(avg(by('es')) * 10) / 10,
    msMedian: Math.round(quantile(rows.map((r) => r.ms), 0.5)), msP90: Math.round(quantile(rows.map((r) => r.ms), 0.9)),
    rows,
  };
}
