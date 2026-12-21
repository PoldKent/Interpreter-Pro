// Corrección de la traducción con la tarjeta gráfica (Qwen3 4B, Apache 2.0), como Whisper corrige el texto en vivo.
// La traducción rápida (Firefox Translations o el traductor de Chrome) aparece al instante; unos 2 s después, Qwen3
// la sustituye por una mejor:
//   inglés → español: Qwen3 revisa la traducción rápida (corrige errores y pasa el «tú» a «usted»);
//   español → inglés: Qwen3 traduce la frase directamente, con las dos frases anteriores como contexto.
// Es el «modo mixto» de la prueba de traductores (prueba-traduccion.html): chrF 73,5 frente a 69,2 de Firefox y
// 70,9 de Chrome, igual en Chrome y en el programa para Windows (RX 9070, 2026-12-21).
//
// El modelo (unos 2,8 GB) se descarga la primera vez y queda guardado. Se carga cuando hace falta (la primera frase
// traducida con la sesión en marcha) en un worker propio (js/mt-llm-worker.js). Si no carga, la aplicación sigue con
// la traducción rápida y lo vuelve a intentar en la siguiente sesión.

const MODEL = { kind: 'llm', id: 'onnx-community/Qwen3-4B-ONNX', device: 'webgpu', dtype: 'q4f16' };
const MAX_QUEUE = 4;      // si se acumulan más frases, las más antiguas se quedan con la traducción rápida
const MAX_AGE_MS = 45000; // una frase dicha hace más de 45 s ya no se corrige
const CACHE_MAX = 300;
const ANSWER_MS = 60000;  // sin respuesta en este tiempo, el proceso se da por bloqueado y se vuelve a cargar
const WARM_MS = 240000;   // la primera frase además compila los sombreadores
const MAX_ERRORS = 3;     // errores seguidos antes de volver a cargarlo
const MAX_RESTARTS = 2;   // por sesión

const REFUSAL = /\b(I'm sorry|I am sorry|I can't|I cannot|I don't have|as an AI|Lo siento|no puedo)\b/i;
// La corrección se descarta si no parece una traducción (vacía, una respuesta o de longitud muy distinta).
export function plausible(fix, src, ref) {
  if (!fix || (REFUSAL.test(fix) && !REFUSAL.test(src))) return false;
  const r = fix.length / Math.max(1, ref.length);
  return r > 0.5 && r < 1.8;
}

export class TrRefiner {
  // onStatus({ state: 'loading'|'ready'|'error'|'off', text }) para Ajustes › Traducción.
  constructor(transcript, onStatus = () => {}) {
    this.t = transcript;
    this.onStatus = onStatus;
    this.state = 'idle';
    this.w = null;
    this.queue = [];
    this.busy = false;
    this.n = 0;
    this.errors = 0;
    this.restarts = 0;
    this.wait = new Map();
    this.cache = new Map();
    this.stats = { done: 0, kept: 0, dropped: 0, ms: [] };
  }

  get ready() { return this.state === 'ready'; }

  start() {
    if (this.state !== 'idle') return;
    this.state = 'loading';
    this.onStatus({ state: 'loading', text: 'Preparando la corrección con la tarjeta gráfica…' });
    const w = this.w = new Worker(new URL('./mt-llm-worker.js', import.meta.url), { type: 'module' });
    this.w.onerror = (e) => this.fail(e.message || 'el proceso se cerró');
    this.w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === 'tick') { if (m.text && this.state === 'loading') this.onStatus({ state: 'loading', text: `Corrección con la tarjeta gráfica: ${m.text}` }); }
      else if (m.type === 'ready') {
        // Primera frase de calentamiento: compila los sombreadores antes de la primera frase real.
        this.call({ lang: 'en', text: 'Good morning.' }, '', undefined, WARM_MS).catch(() => {}).finally(() => {
          if (this.w !== w || this.state !== 'loading') return;
          this.state = 'ready';
          this.onStatus({ state: 'ready', text: 'Corrección con la tarjeta gráfica activa (Qwen3 4B).' });
          this.pump();
        });
      } else if (m.type === 'error') this.fail(m.message);
      else if (m.type === 'out') { const f = this.wait.get(m.n); this.wait.delete(m.n); if (f) f(m); }
    };
    this.w.postMessage({ type: 'load', ...MODEL });
  }

  fail(msg) {
    if (this.state === 'off') return;
    console.warn('Corrección de la traducción:', msg);
    this.stop();
    this.state = 'off';
    this.onStatus({ state: 'error', text: `No se pudo cargar la corrección con la tarjeta gráfica (${msg}). Se usa la traducción rápida; se volverá a intentar en la próxima sesión.` });
  }

  // El proceso falla varias veces seguidas o no responde (por ejemplo, la tarjeta gráfica se reinició): se vuelve a
  // cargar desde la copia guardada, conservando las frases que esperan.
  restart(why) {
    if (this.restarts >= MAX_RESTARTS) { this.fail(why); return; }
    console.warn('Corrección de la traducción, se vuelve a cargar:', why);
    const waiting = this.queue, n = this.restarts + 1;
    this.stop(true);
    this.restarts = n; this.queue = waiting;
    this.start();
  }

  // Libera la tarjeta gráfica. Con again = true se podrá volver a cargar (por ejemplo, en la próxima sesión).
  stop(again = false) {
    if (this.w) this.w.terminate();
    this.w = null;
    for (const f of this.wait.values()) f({ error: 'detenido' });
    this.wait.clear();
    this.queue = [];
    this.busy = false;
    this.errors = 0; this.restarts = 0;
    if (again) this.state = 'idle';
  }

  call(s, ctx, draft, limit = ANSWER_MS) {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { if (this.wait.has(n)) this.restart('no responde'); }, limit);
      this.wait.set(n, (m) => { clearTimeout(timer); if (m.error) reject(new Error(m.error)); else resolve(m.text); });
      this.w.postMessage({ type: 'tr', n, s, ctx, draft });
    });
  }

  // Pide la corrección de una frase ya traducida. src: texto original; base: traducción rápida; ctx: frases anteriores.
  submit(line, src, base, ctx) {
    if (this.state === 'off') return;
    const key = `${line.lang}|${src}`;
    if (this.cache.has(key)) { this.apply(line, src, this.cache.get(key)); return; }
    if (this.state === 'idle') this.start();
    this.queue = this.queue.filter((j) => j.line !== line);
    this.queue.push({ line, src, base, ctx, key, at: Date.now() });
    while (this.queue.length > MAX_QUEUE) { this.queue.shift(); this.stats.dropped++; }
    this.pump();
  }

  async pump() {
    if (!this.ready || this.busy || !this.queue.length) return;
    const job = this.queue.shift();
    if (Date.now() - job.at > MAX_AGE_MS || job.line.trSrc !== job.src) { this.stats.dropped++; this.pump(); return; }
    this.busy = true;
    const t0 = Date.now(), w = this.w;
    try {
      const s = { lang: job.line.lang, text: job.src };
      // Inglés → español: revisa la traducción rápida. Español → inglés: traduce directamente.
      const out = String(await this.call(s, job.ctx, job.line.lang === 'en' ? job.base : undefined) || '').replace(/\s+/g, ' ').trim();
      this.errors = 0;
      this.stats.ms.push(Date.now() - t0); if (this.stats.ms.length > 50) this.stats.ms.shift();
      if (plausible(out, job.src, job.base)) {
        this.cache.set(job.key, out);
        if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value);
        this.apply(job.line, job.src, out);
      } else this.stats.kept++;
    } catch (e) {
      if (this.w === w && this.state === 'ready') {
        console.warn('Corrección de la traducción:', e);
        if (++this.errors >= MAX_ERRORS) this.restart(e.message || 'errores seguidos');
      }
    } finally {
      // Si el proceso se cambió mientras tanto, la frase en curso ya no es de este.
      if (this.w === w) { this.busy = false; this.pump(); }
    }
  }

  apply(line, src, out) {
    if (!this.t.lines.includes(line) || line.trSrc !== src) return;
    this.stats.done++;
    if (line.tr === out) { line.trFix = true; return; }
    line.tr = out;
    line.trFix = true;
    this.t.emit({ type: 'tr', line });
    if (!line.pending) this.t.save();
  }

  median() { const a = [...this.stats.ms].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; }
}
