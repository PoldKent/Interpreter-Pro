// Traducción automática de cada frase (inglés <-> español). Traducción rápida: Firefox Translations, libre y sin
// conexión (js/local-mt.js), o el traductor integrado de Chrome (js/chrome-mt.js) donde existe; con tarjeta gráfica,
// un modelo de lenguaje la corrige 1 o 2 s después (js/tr-refiner.js). DeepL queda disponible en el código (trEngine = 'deepl'), oculto en los ajustes.
// Los traductores rápidos tutean y a veces pierden una cifra: js/formal-es.js lo corrige con reglas, sin gastar procesador.
// En cuanto una frase se cierra se envía a DeepL y su traducción aparece junto a ella. Si después la frase se corrige
// (por ejemplo, con Whisper), se vuelve a traducir solo si el texto cambió. La línea en vivo no se traduce: cambia
// a cada momento y la traducción parpadearía.
//
// DeepL no acepta llamadas directas desde un navegador, así que cada frase pasa por un pequeño puente
// (supabase/functions/deepl) con la clave de DeepL de la propia persona, que se guarda solo en este equipo.

import { polish } from './formal-es.js';

export const TR_ENDPOINT = 'https://rfgkoqkvkixdqcitxqef.supabase.co/functions/v1/deepl';

const CONTEXT_LINES = 3;       // frases anteriores que se envían como contexto (DeepL no las cobra)
const CONTEXT_WINDOW = 120000; // solo si se dijeron en los últimos 2 minutos
const DEBOUNCE_MS = 120;       // agrupa las correcciones seguidas de una misma frase
const MAX_PARALLEL = 2;
const CACHE_MAX = 400;

const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

export const useDeepl = (s) => s.trEngine === 'deepl';

export function targetFor(lang, settings) {
  if (!useDeepl(settings)) return lang === 'en' ? 'es' : lang === 'es' ? 'en' : '';
  if (lang === 'en') return settings.trEs === 'ES' ? 'ES' : 'ES-419';
  if (lang === 'es') return 'EN-US';
  return '';
}

// Una llamada al puente. Devuelve { status, data }; lanza un error solo si no hay conexión.
export async function callDeepl(key, payload, { endpoint = TR_ENDPOINT, fetchImpl = fetch, timeoutMs = 10000 } = {}) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : 0;
  try {
    const r = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-deepl-key': key },
      body: JSON.stringify(payload),
      signal: ctl ? ctl.signal : undefined,
    });
    let data = null;
    try { data = await r.json(); } catch (e) { /* sin cuerpo */ }
    return { status: r.status, data };
  } finally { clearTimeout(timer); }
}

// Caracteres usados y límite del mes, para mostrarlo en Ajustes al comprobar la clave.
export async function deeplUsage(key, opts) {
  const r = await callDeepl(key, { op: 'usage' }, opts);
  return r;
}

export class LiveTranslator {
  // getSettings(): ajustes actuales. hooks.onProblem(kind, detail): 'key' | 'quota' | 'offline' | 'error'.
  // hooks.onOk(): una traducción llegó bien (para quitar un aviso anterior).
  // local: traductor sin conexión (LocalMT de js/local-mt.js).
  constructor(transcript, getSettings, hooks = {}, opts = {}, local = null) {
    this.local = local;
    this.t = transcript;
    this.get = getSettings;
    this.hooks = hooks;
    this.opts = opts;
    this.timers = new Map();   // id de frase -> temporizador
    this.queue = [];
    this.running = 0;
    this.cache = new Map();    // "EN>ES-419|texto" -> traducción
    this.blocked = '';         // 'key' o 'quota': no se insiste hasta cambiar la clave o el ajuste
    this.retryAt = 0;
    this.stats = { sent: 0, chars: 0, ms: [], errors: 0 };
    this.unsub = transcript.subscribe((ev) => this.onEvent(ev));
  }

  destroy() { this.unsub && this.unsub(); for (const t of this.timers.values()) clearTimeout(t); this.timers.clear(); }

  get active() {
    const s = this.get();
    return !!(s.translate && (useDeepl(s) ? norm(s.deeplKey) : this.local));
  }

  // Al cambiar la clave o activar la traducción se vuelve a intentar.
  reset() { this.blocked = ''; this.retryAt = 0; }

  onEvent(ev) {
    if (ev.type === 'add' || ev.type === 'insert' || ev.type === 'update') this.schedule(ev.line);
  }

  needs(line) {
    if (!line || !(line.lang === 'en' || line.lang === 'es')) return false;
    const text = norm(line.text);
    if (!text || !/[\p{L}\p{N}]/u.test(text)) return false;
    return !(line.tr && line.trSrc === text && line.trTo === targetFor(line.lang, this.get()));
  }

  schedule(line) {
    if (!this.active || this.blocked || !this.needs(line)) return;
    if (!line.trWait) { line.trWait = true; this.t.emit({ type: 'tr', line }); }
    clearTimeout(this.timers.get(line.id));
    this.timers.set(line.id, setTimeout(() => { this.timers.delete(line.id); this.enqueue(line); }, DEBOUNCE_MS));
  }

  // Traduce ahora las últimas frases que aún no tienen traducción (al activar la traducción).
  catchUp(n = 3) {
    if (!(n > 0)) return;
    const lines = this.t.lines.slice(-n);
    for (const l of lines) this.schedule(l);
  }

  enqueue(line) {
    if (!this.queue.includes(line)) this.queue.push(line);
    this.pump();
  }

  pump() {
    // El traductor local trabaja de una frase en una (y tarda unas decenas de milisegundos).
    const max = useDeepl(this.get()) ? MAX_PARALLEL : 1;
    while (this.running < max && this.queue.length) {
      // Si se juntan varias, primero la más reciente: es la que se está leyendo.
      const line = useDeepl(this.get()) ? this.queue.shift() : this.queue.splice(this.queue.reduce((k, l, i, q) => (l.t >= q[k].t ? i : k), 0), 1)[0];
      this.running++;
      this.translate(line).finally(() => { this.running--; this.pump(); });
    }
  }

  context(line) {
    const i = this.t.lines.indexOf(line);
    if (i <= 0) return '';
    const out = [];
    for (let j = i - 1; j >= 0 && out.length < CONTEXT_LINES; j--) {
      const l = this.t.lines[j];
      if (!l || line.t - l.t > CONTEXT_WINDOW) break;
      if (l.text) out.unshift(l.text);
    }
    return out.join(' ');
  }

  finish(line, tr, text, to) {
    if (tr != null) { line.tr = tr; line.trSrc = text; line.trTo = to; delete line.trFix; }
    delete line.trWait;
    this.t.emit({ type: 'tr', line });
    if (tr != null && !line.pending) this.t.save();
  }

  async translate(line) {
    if (!this.t.lines.includes(line)) return;
    const s = this.get();
    if (!this.active || this.blocked) { this.finish(line, null); return; }
    if (!this.needs(line)) { if (line.trWait) this.finish(line, null); return; }
    const wait = this.retryAt - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const text = norm(line.text);
    const source = line.lang.toUpperCase();
    const target = targetFor(line.lang, s);
    const ck = `${source}>${target}|${text}`;
    if (this.cache.has(ck)) { this.finish(line, this.cache.get(ck), text, target); this.refine(line, text); return; }
    const t0 = Date.now();
    if (!useDeepl(s)) {
      let tr;
      try { tr = polish(norm(await this.local.translate(text, line.lang, target)), text, line.lang); } catch (e) {
        this.finish(line, null);
        // Se detuvo a propósito (por ejemplo, al cambiar de traductor): no es un problema.
        if (e && e.cancelled) { this.schedule(line); return; }
        this.stats.errors++;
        console.warn('Traducción local:', e);
        this.hooks.onProblem && this.hooks.onProblem('local', e);
        return;
      }
      this.stats.sent++; this.stats.chars += text.length;
      this.stats.ms.push(Date.now() - t0); if (this.stats.ms.length > 50) this.stats.ms.shift();
      this.cache.set(ck, tr);
      if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value);
      const changed = norm(line.text) !== text;
      this.finish(line, tr, text, target);
      if (changed) this.schedule(line);
      else this.refine(line, text);
      this.hooks.onOk && this.hooks.onOk();
      return;
    }
    let r;
    try {
      r = await callDeepl(norm(s.deeplKey), { text: [text], source, target, context: this.context(line) }, this.opts);
    } catch (e) {
      this.stats.errors++;
      this.retryAt = Date.now() + 3000;
      line.trTries = (line.trTries || 0) + 1;
      if (line.trTries < 3) { this.queue.push(line); this.hooks.onProblem && this.hooks.onProblem('offline'); }
      else { delete line.trTries; this.finish(line, null); this.hooks.onProblem && this.hooks.onProblem('offline'); }
      return;
    }
    if (r.status === 200 && r.data && Array.isArray(r.data.translations) && r.data.translations[0]) {
      const tr = norm(r.data.translations[0].text);
      this.stats.sent++; this.stats.chars += text.length;
      this.stats.ms.push(Date.now() - t0); if (this.stats.ms.length > 50) this.stats.ms.shift();
      this.cache.set(ck, tr);
      if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value);
      delete line.trTries;
      // Si la frase cambió mientras se traducía, se vuelve a traducir con el texto nuevo.
      const changed = norm(line.text) !== text;
      this.finish(line, tr, text, target);
      if (changed) this.schedule(line);
      this.hooks.onOk && this.hooks.onOk();
      return;
    }
    this.stats.errors++;
    if (r.status === 401 || r.status === 403) { this.blocked = 'key'; this.dropAll(); this.hooks.onProblem && this.hooks.onProblem('key'); return; }
    if (r.status === 456) { this.blocked = 'quota'; this.dropAll(); this.hooks.onProblem && this.hooks.onProblem('quota'); return; }
    if (r.status === 429 || r.status === 529 || r.status >= 500) {
      this.retryAt = Date.now() + (r.status === 429 ? 2000 : 4000);
      line.trTries = (line.trTries || 0) + 1;
      if (line.trTries < 3) { this.queue.push(line); return; }
    }
    delete line.trTries;
    this.finish(line, null);
    this.hooks.onProblem && this.hooks.onProblem('error', r.status);
  }

  // Corrección con la tarjeta gráfica (js/tr-refiner.js), si está disponible: recibe la traducción rápida y las dos
  // frases anteriores como contexto.
  refine(line, text) {
    if (!this.hooks.refine || line.trSrc !== text) return;
    const i = this.t.lines.indexOf(line);
    const ctx = this.t.lines.slice(Math.max(0, i - 2), Math.max(0, i)).map((l) => norm(l.text)).filter(Boolean).join('\n');
    this.hooks.refine(line, text, line.tr, ctx);
  }

  // Sin clave válida o sin caracteres: se quitan las esperas para no dejar franjas animadas.
  dropAll() {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    const pending = this.queue.splice(0);
    for (const l of this.t.lines.slice(-50)) if (l.trWait || pending.includes(l)) this.finish(l, null);
  }
}
