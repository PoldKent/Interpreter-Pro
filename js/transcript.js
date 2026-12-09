// Historial de subtítulos: frases confirmadas (no cambian nunca) y una línea en vivo aparte.
// Se guarda en el navegador para no perder lo escuchado al recargar o cerrar la ventana flotante.

const KEY = 'ip.transcript.v1';
const MAX_LINES = 5000;

export class Transcript {
  constructor() {
    this.lines = [];
    this.live = null; // { lang, text } o null
    this.subs = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (Array.isArray(saved)) this.lines = saved.filter((l) => l && typeof l.text === 'string');
    } catch (e) { /* sin almacenamiento */ }
    this.nextId = this.lines.reduce((m, l) => Math.max(m, l.id || 0), 0) + 1;
  }

  subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
  emit(ev) { this.subs.forEach((fn) => fn(ev)); }

  add(text, lang, clearLive = true) {
    const line = { id: this.nextId++, t: Date.now(), lang, text };
    this.lines.push(line);
    let dropped = 0;
    if (this.lines.length > MAX_LINES) { dropped = this.lines.length - MAX_LINES; this.lines.splice(0, dropped); }
    if (clearLive) this.live = null;
    this.save();
    this.emit({ type: 'add', line, dropped, clearLive });
  }

  setLive(text, lang) {
    this.live = text ? { text, lang } : null;
    this.emit({ type: 'live', live: this.live });
  }

  clear() {
    this.lines = [];
    this.live = null;
    this.save();
    this.emit({ type: 'reset' });
  }

  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(this.lines)); } catch (e) { /* lleno o bloqueado */ }
    }, 300);
  }

  asText() {
    return this.lines.map((l) => l.text).join('\n');
  }

  asSrt() {
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    const fmt = (ms) => {
      const d = new Date(ms);
      return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())},${pad(d.getMilliseconds(), 3)}`;
    };
    return this.lines.map((l, i) => {
      const next = this.lines[i + 1];
      const end = next ? Math.min(next.t, l.t + 8000) : l.t + 4000;
      return `${i + 1}\n${fmt(l.t)} --> ${fmt(end)}\n${l.text}\n`;
    }).join('\n');
  }
}
