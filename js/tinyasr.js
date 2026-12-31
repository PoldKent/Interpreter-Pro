// Corrector de turnos sin tarjeta gráfica (TinyASR, js/tinyasr-worker.js), solo en la página de pruebas: corrige cada turno
// con las mismas reglas que Whisper en la aplicación (js/turns.js) y mide lo que le cuesta al equipo.
import { ui, workerOpts } from './i18n.js';
import { clean } from './phrase-text.js';
import { Turns, turnValid, restore, shareText } from './turns.js';

const SR = 16000;
const SKIP = 3;           // palabras seguidas de Kroko que faltan: se las saltó (con Whisper, 4)
const WAITING = 2;        // turnos esperando; con más, los viejos se quedan como están, igual que en la aplicación
const IDLE_MS = 2500;     // como TURN_IDLE_MS en main.js

// Texto nuevo de cada línea del turno, o null si la corrección no vale. lines: textos que se ven ahora.
export function correctTurn(kroko, after, lang, lines) {
  const a = clean(kroko), b = clean(after);
  return b && turnValid(a, b, lang) ? shareText(restore(b, a, SKIP), lines) : null;
}

export class TinyCorrector {
  // onProgress(fracción) durante la descarga.
  static load(onProgress, signal = null) {
    return new Promise((resolve, reject) => {
      const c = new TinyCorrector(), size = {};
      c.worker = new Worker(new URL('./tinyasr-worker.js', import.meta.url), workerOpts());
      const fail = (e) => { c.close(); reject(e); };
      c.worker.onmessage = ({ data: m }) => {
        if (m.type === 'progress') { size[m.file] = m.loaded; onProgress(Object.values(size).reduce((a, b) => a + b, 0) / 34138702); }
        else if (m.type === 'ready') { c.loadMs = m.ms; resolve(c); }
        else if (m.type === 'error' && m.id == null) fail(new Error(m.message));
        else c.result(m);
      };
      c.worker.onerror = (ev) => fail(new Error(ev.message || ui('no se pudo iniciar el motor de reconocimiento')));
      if (signal) signal.addEventListener('abort', () => fail(signal.reason), { once: true });
      c.worker.postMessage({ type: 'load' });
    });
  }
  // speaking(): hay una frase abierta o por terminar; apply(items, textos, idioma): cambia las líneas.
  begin({ speaking, linesOf, apply }) {
    Object.assign(this, { speaking, linesOf, apply, queue: [], busy: null, timer: 0, idle: null });
    this.stats = { turns: 0, applied: 0, rejected: 0, dropped: 0, failed: 0, ms: 0, audio: 0, slowest: 0, memory: 0, delays: [] };
    this.turns = new Turns((t) => this.send(t));
  }
  hear(id, audio, start) { this.turns.hear(id, audio, start); }
  final(phrase) { this.turns.final(phrase); this.soon(); }
  soon() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (this.speaking()) this.soon(); else this.turns.close(); }, IDLE_MS);
  }
  send(t) {
    t.at = performance.now();
    this.stats.turns++;
    this.queue.push(t);
    while (this.queue.length > WAITING) { this.queue.shift(); this.stats.dropped++; }
    this.next();
  }
  next() {
    if (this.busy || !this.queue.length) { if (!this.busy && this.idle) this.idle(); return; }
    const t = this.busy = this.queue.shift();
    t.seconds = t.audio.length / SR;
    this.worker.postMessage({ type: 'turn', id: t.id, lang: t.lang, audio: t.audio }, [t.audio.buffer]);
    t.audio = null;
  }
  result(m) {
    const t = this.busy, s = this.stats;
    if (!t || m.id !== t.id) return;
    this.busy = null;
    if (m.type === 'error') { s.failed++; s.error = m.message; } else {
      s.ms += m.ms; s.audio += t.seconds; s.slowest = Math.max(s.slowest, m.ms); s.memory = Math.max(s.memory, m.memory);
      const lines = this.linesOf(t.items), texts = lines && correctTurn(t.kroko, m.text, t.lang, lines.map((l) => l.text));
      if (texts) { s.applied++; s.delays.push((performance.now() - t.at) / 1000); this.apply(lines, texts, t.lang); } else s.rejected++;
    }
    this.next();
  }
  // Cierra el último turno y espera a que termine lo pendiente, como mucho `ms`.
  finish(ms) {
    clearTimeout(this.timer);
    this.turns.close();
    if (!this.busy && !this.queue.length) return Promise.resolve();
    return new Promise((r) => { this.idle = r; setTimeout(r, ms); });
  }
  close() { clearTimeout(this.timer); if (this.worker) this.worker.terminate(); if (this.idle) this.idle(); }
}
