// Parte «Traducción» de la página de pruebas (prueba.html): compara, en este equipo, las traducciones que puede dar la
// aplicación con frases de llamadas (js/mt-bench-data.js). Se mide:
//   precisión: chrF contra la referencia (0-100, más es mejor);
//   datos: cifras, dosis, correos, teléfonos y direcciones que siguen en la traducción;
//   trato: frases en inglés que quedaron en «tú» en lugar de «usted»;
//   velocidad: mediana y p90 por frase, ya cargado el modelo.

import { ui, workerOpts } from './i18n.js';
import { BIG_MODELS } from './device.js';
import { MT_SENTENCES, keeps, usesTu } from './mt-bench-data.js';
import { LocalMT } from './local-mt.js';
import { polish } from './formal-es.js';
import { plausible, REFINE_MODELS } from './tr-refiner.js';

// Con `llm`, modo mixto, igual que la aplicación (js/tr-refiner.js): inglés → español, el modelo corrige el borrador del
// traductor rápido (`base`); español → inglés, el modelo traduce la frase con el contexto.
// Se retiraron los que perdieron en las pruebas de la v1.7: Phi-4 mini (no carga), Granite 4.0 micro (67,3), Opus-MT
// (65,6), Qwen3 4B solo (68,4) y Qwen3 corrigiendo los dos sentidos (71,7). Con las 64 frases de
// ahora, Gemma 4 E2B (78,6) superó a Qwen3 4B (75,0) y es el predeterminado desde la v1.19.0.
const { gemma: GEMMA, qwen: QWEN } = REFINE_MODELS;
export const CANDIDATES = [
  { id: 'firefox', name: 'Firefox Translations', note: ui('Libre · procesador · 50 MB'), base: 'firefox', def: true },
  { id: 'chrome', name: ui('Traductor de Chrome'), note: ui('No es libre · procesador · solo en Chrome 138 o posterior'), base: 'chrome', def: true },
  { id: 'firefox+gemma4', name: ui('Firefox + Gemma 4 E2B'), note: ui('Libre · tarjeta gráfica · 3,1 GB (los mismos que usa la aplicación)'), base: 'firefox', llm: GEMMA, def: true },
  { id: 'chrome+gemma4', name: ui('Chrome + Gemma 4 E2B'), note: ui('Tarjeta gráfica · lo que usa la aplicación en Chrome'), base: 'chrome', llm: GEMMA, def: true },
  { id: 'firefox+qwen3', name: ui('Firefox + Qwen3 4B'), note: ui('Libre · tarjeta gráfica · 2,8 GB · la otra opción de Ajustes'), base: 'firefox', llm: QWEN, def: false },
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
  if (!('Translator' in self)) return { ok: false, text: ui('Este navegador no tiene el traductor integrado (necesita Chrome 138 o posterior en el ordenador).') };
  const st = {};
  for (const [a, b] of CHROME_DIRS) {
    // availability() a veces no responde (por ejemplo, sin el componente de traducción): máximo 8 s.
    try { st[a] = chromeTr[a] ? 'available' : await Promise.race([self.Translator.availability({ sourceLanguage: a, targetLanguage: b }), new Promise((r) => setTimeout(() => r('sin respuesta'), 8000))]); } catch (e) { st[a] = 'error'; }
  }
  const name = { available: ui('listo'), downloadable: ui('sin descargar'), downloading: ui('descargando'), unavailable: ui('no disponible'), error: 'error', 'sin respuesta': ui('Chrome no responde') };
  return { ok: st.en === 'available' && st.es === 'available', st, text: ui`Inglés → español: ${name[st.en] || st.en}. Español → inglés: ${name[st.es] || st.es}.` };
}
// Llamar directamente desde el manejador del clic, sin ningún await antes.
export function prepareChrome(onProgress = () => {}) {
  if (!('Translator' in self)) return Promise.reject(new Error(ui('Este navegador no tiene el traductor integrado.')));
  const next = CHROME_DIRS.find(([a]) => !chromeTr[a]);
  if (!next) return Promise.resolve();
  const [a, b] = next;
  return self.Translator.create({
    sourceLanguage: a, targetLanguage: b,
    monitor: (m) => m.addEventListener('downloadprogress', (e) => onProgress(ui`${a.toUpperCase()} → ${b.toUpperCase()}: descargando ${Math.round(e.loaded * 100)} %`)),
  }).then((t) => { chromeTr[a] = t; });
}

// ---------- Modelos de lenguaje, en un worker ----------
class WorkerEngine {
  constructor(c, a) { this.c = c; this.a = a; this.w = null; this.n = 0; this.wait = new Map(); }
  load(onTick) {
    this.w = new Worker(new URL('./mt-llm-worker.js', import.meta.url), workerOpts());
    return new Promise((resolve, reject) => {
      this.cancel = reject;
      this.w.onerror = (e) => reject(new Error(e.message || ui('el worker se cerró')));
      this.w.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === 'tick') onTick(m.text);
        else if (m.type === 'ready') resolve();
        else if (m.type === 'error') reject(new Error(m.message));
        else if (m.type === 'out') { const f = this.wait.get(m.n); this.wait.delete(m.n); if (f) f(m); }
      };
      this.w.postMessage({ type: 'load', kind: 'llm', tjs: this.c.tjs, main: this.c.main, ...this.a });
    });
  }
  translate(s, ctx, draft) {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      this.wait.set(n, (m) => (m.error ? reject(new Error(m.error)) : resolve(m.text)));
      this.w.postMessage({ type: 'tr', n, s, ctx, draft });
    });
  }
  close() {
    if (this.w) this.w.terminate();
    this.w = null;
    if (this.cancel) this.cancel(new Error('detenido'));
    for (const f of this.wait.values()) f({ error: 'detenido' });
    this.wait.clear();
  }
}

let firefoxShared = null;
async function firefoxEngine(onProgress) {
  if (!firefoxShared) {
    const mt = new LocalMT((st) => { if (st.state === 'loading') onProgress(ui`descargando ${st.pct} %`); });
    firefoxShared = (async () => {
      await mt.translate('Hello.', 'en', 'es'); await mt.translate('Hola.', 'es', 'en');
      return { device: 'procesador', translate: (s) => mt.translate(s.text, s.lang, s.lang === 'en' ? 'es' : 'en') };
    })();
    firefoxShared.catch(() => { firefoxShared = null; });
  }
  return firefoxShared;
}

// ---------- Traductores ----------
// El modelo grande se conserva entre dos candidatos que usan el mismo y se cierra al cambiar de modelo o al terminar.
let llm = null; // { key, eng, ready }
export function closeEngines() { if (llm) llm.eng.close(); llm = null; }
async function llmEngine(m, tick) {
  if (llm && llm.key === m.id) return llm.ready;
  closeEngines();
  if (!BIG_MODELS) throw new Error(ui('no cabe en la memoria de este equipo'));
  if (!(navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null))) throw new Error(ui('necesita una tarjeta gráfica con WebGPU'));
  const eng = new WorkerEngine(m, { id: m.id, dtype: m.dtype, device: 'webgpu' });
  const mine = { key: m.id, eng, ready: eng.load(tick).then(() => eng) };
  llm = mine;
  try { return await mine.ready; } catch (e) { if (llm === mine) closeEngines(); throw e; }
}
async function chromeEngine() {
  const st = await chromeState();
  if (!st.ok) throw new Error('Translator' in self ? ui('pulse antes «Preparar el traductor de Chrome» hasta que los dos sentidos digan «listo»') : ui('este navegador no lo tiene'));
  for (const [a, b] of CHROME_DIRS) if (!chromeTr[a]) chromeTr[a] = await self.Translator.create({ sourceLanguage: a, targetLanguage: b });
  return { device: 'procesador', translate: (s) => chromeTr[s.lang].translate(s.text) };
}
export const baseEngine = (base, onProgress = () => {}) => (base === 'chrome' ? chromeEngine() : firefoxEngine(onProgress));

async function makeEngine(c, tick) {
  const raw = await baseEngine(c.base, tick);
  // Con los mismos retoques que la aplicación («usted» y cifras, js/formal-es.js).
  const base = { ...raw, translate: async (s) => polish(await raw.translate(s), s.text, s.lang) };
  if (!c.llm) return base;
  const eng = await llmEngine(c.llm, tick);
  return {
    device: ui('tarjeta gráfica'),
    translate: async (s, ctx) => {
      const draft = await base.translate(s);
      let fix = '';
      try { fix = String(await eng.translate(s, ctx, s.lang === 'en' ? draft : undefined) || '').trim(); } catch (e) { if (e.message === 'detenido') throw e; }
      return plausible(fix, s.text, draft) ? polish(fix, s.text, s.lang) : draft;
    },
  };
}

// El traductor rápido que usa la aplicación en este equipo (pickTrBase en main.js): el de Chrome si está listo y no se
// eligió Firefox en Ajustes; si no, Firefox Translations. Con los mismos retoques («usted» y cifras).
export async function appTranslator(settings, onProgress = () => {}) {
  const chrome = settings.trEngine !== 'local' && (await chromeState()).ok;
  const eng = await makeEngine({ base: chrome ? 'chrome' : 'firefox' }, onProgress);
  for (const [lang, text] of [['en', 'Good morning.'], ['es', 'Buenos días.']]) await eng.translate({ lang, text });
  return { name: chrome ? ui('Traductor de Chrome') : 'Firefox Translations', translate: (line) => eng.translate(line) };
}

const avg = (xs) => Math.round((xs.reduce((n, x) => n + x, 0) / (xs.length || 1)) * 10) / 10;

// Mide un candidato con todas las frases. onProgress(texto, fracción); signal: AbortSignal del botón «Detener».
export async function runCandidate(c, { onProgress, signal }) {
  const t0 = performance.now();
  // Si la carga pasa 10 minutos sin ningún avance (ni bytes descargados ni pasos), se da por fallida.
  let last = Date.now();
  const tick = (t) => { last = Date.now(); if (t) onProgress(t, 0); };
  let timer, stop;
  const halted = new Promise((_, reject) => {
    timer = setInterval(() => { if (Date.now() - last > 600000) reject(new Error(ui('la carga se detuvo (10 minutos sin avance)'))); }, 5000);
    stop = () => { reject(signal.reason); closeEngines(); };
    if (signal) { if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true }); }
  });
  halted.catch(() => {});
  let eng;
  try {
    onProgress('preparando', 0);
    try { eng = await Promise.race([makeEngine(c, tick), halted]); }
    catch (e) { closeEngines(); throw e; }
    finally { clearInterval(timer); }
    const loadMs = performance.now() - t0;
    await Promise.race([eng.translate({ lang: 'en', text: 'Good morning.' }, ''), halted]); // la primera frase prepara el modelo
    const rows = [];
    for (let i = 0; i < MT_SENTENCES.length; i++) {
      if (signal) signal.throwIfAborted();
      const s = MT_SENTENCES[i];
      const ctx = MT_SENTENCES.slice(Math.max(0, i - 2), i).map((x) => x.text).join('\n');
      onProgress(ui`frase ${i + 1} de ${MT_SENTENCES.length}`, i / MT_SENTENCES.length);
      const a = performance.now();
      let out = '';
      try { out = String(await Promise.race([eng.translate(s, ctx), halted]) || '').trim(); }
      catch (e) { if (signal && signal.aborted) throw signal.reason; out = `[error: ${e.message}]`; }
      const ms = performance.now() - a;
      rows.push({ i, lang: s.lang, out, ms: Math.round(ms), chrf: Math.round(chrf(out, s.ref) * 10) / 10,
        lost: (s.keep || []).filter((k) => !keeps(out, k)).map((k) => (Array.isArray(k) ? k[0] : k)), tu: s.lang === 'en' && usesTu(out) });
    }
    const of = (f) => avg(rows.filter(f).map((r) => r.chrf));
    const ms = rows.map((r) => r.ms);
    const data = MT_SENTENCES.reduce((n, s) => n + (s.keep || []).length, 0);
    return {
      id: c.id, name: c.name, device: eng.device, loadS: Math.round(loadMs / 100) / 10,
      chrf: of(() => true), chrfEnEs: of((r) => r.lang === 'en'), chrfEsEn: of((r) => r.lang === 'es'),
      data, kept: data - rows.reduce((n, r) => n + r.lost.length, 0), tu: rows.filter((r) => r.tu).length, en: rows.filter((r) => r.lang === 'en').length,
      msMedian: Math.round(quantile(ms, 0.5)), msP90: Math.round(quantile(ms, 0.9)), rows,
    };
  } finally { clearInterval(timer); if (signal) signal.removeEventListener('abort', stop); }
}

// ¿Empatan dos traductores? Diferencia media de precisión por frase, con un margen del 95 %.
export function clearlyBetter(a, b) {
  const d = a.rows.map((r, i) => r.chrf - b.rows[i].chrf);
  const mean = d.reduce((n, x) => n + x, 0) / d.length;
  const sd = Math.sqrt(d.reduce((n, x) => n + (x - mean) ** 2, 0) / (d.length - 1));
  return mean - 1.96 * sd / Math.sqrt(d.length) > 0;
}
