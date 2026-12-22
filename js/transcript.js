// Historial de subtítulos: frases confirmadas (solo cambian si llega una corrección) y una línea en vivo aparte.
// Se guarda en el navegador para no perder lo escuchado al recargar o cerrar la ventana flotante.

const KEY = 'ip.transcript.v1';
const MAX_LINES = 5000;
const CONTEXT_MS = 45000; // lo dicho hace más tiempo no decide cómo se escribe un dato
const SAVE_MS = 1500; // como mucho, una escritura cada 1,5 s (con miles de frases, cada una cuesta procesador)

export class Transcript {
  constructor() {
    this.lines = [];
    this.live = null; // { lang, text } o null
    this.subs = new Set();
    // format(texto, idioma, lo dicho justo antes): da su forma a los correos, teléfonos y direcciones dictados
    // (js/dictation.js). Todo lo que se muestra y se guarda pasa por aquí.
    this.format = (text) => text;
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (Array.isArray(saved)) this.lines = saved.filter((l) => l && typeof l.text === 'string');
    } catch (e) { /* sin almacenamiento */ }
    // Al cerrar o recargar la página se guarda lo que aún esperaba, para no perder la última frase.
    addEventListener('pagehide', () => this.flush());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.flush(); });
    this.nextId = this.lines.reduce((m, l) => Math.max(m, l.id || 0), 0) + 1;
  }

  subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
  emit(ev) { this.subs.forEach((fn) => fn(ev)); }

  // Texto en su forma final. line: la línea a la que pertenece (sin ella, va al final del historial).
  shape(text, lang, line = null) {
    if (!text) return text;
    const at = line ? this.lines.indexOf(line) : this.lines.length;
    const now = line ? line.t : Date.now();
    const before = this.lines.slice(Math.max(0, at - 3), Math.max(0, at)).filter((l) => now - l.t < CONTEXT_MS).map((l) => l.text).join(' ');
    try { return this.format(text, lang, before); } catch (e) { console.warn('Formato del dictado:', e); return text; }
  }

  add(text, lang, clearLive = true) {
    const line = { id: this.nextId++, t: Date.now(), lang, text: this.shape(text, lang) };
    this.lines.push(line);
    const dropped = this.trim();
    if (clearLive) this.live = null;
    this.save();
    this.emit({ type: 'add', line, dropped, clearLive });
    return line;
  }

  // Quita las frases más antiguas que pasan del máximo. Devuelve cuántas.
  trim() {
    const dropped = Math.max(0, this.lines.length - MAX_LINES);
    if (dropped) this.lines.splice(0, dropped);
    return dropped;
  }

  // Frase cerrada cuyo texto definitivo aún se está calculando: se muestra ya con el texto provisional
  // y se corrige en su sitio cuando llega la versión final (por ejemplo, la de Whisper).
  addPending(seg, text, lang) {
    const line = { id: this.nextId++, t: Date.now(), lang, text: this.shape(text, lang), seg, pending: true };
    this.lines.push(line);
    const dropped = this.trim();
    this.live = null;
    this.save();
    this.emit({ type: 'add', line, dropped, clearLive: true });
    return line;
  }

  findPending(seg) {
    for (let i = this.lines.length - 1; i >= 0 && i >= this.lines.length - 30; i--) {
      if (this.lines[i].pending && this.lines[i].seg === seg) return this.lines[i];
    }
    return null;
  }

  resolve(line, text, lang) {
    delete line.pending; delete line.seg;
    if (!text) {
      const i = this.lines.indexOf(line);
      if (i >= 0) this.lines.splice(i, 1);
      this.emit({ type: 'remove', line });
    } else {
      line.text = this.shape(text, lang, line); line.lang = lang;
      this.emit({ type: 'update', line });
    }
    this.save();
  }

  // Cambia el texto de una frase en su sitio, aún pendiente (versión de Kroko a la espera de la corrección) o ya
  // confirmada (corrección de la tarjeta gráfica que llegó después). La ventana no la toca mientras esté seleccionada.
  revise(line, text, lang) {
    const shaped = this.shape(text, lang, line);
    if (shaped === line.text && lang === line.lang) return;
    line.text = shaped; line.lang = lang;
    this.emit({ type: 'update', line });
    this.save();
  }

  // Quita una frase confirmada (por ejemplo, la segunda línea de una frase que la corrección dejó en un solo idioma).
  remove(line) {
    const i = this.lines.indexOf(line);
    if (i < 0) return;
    this.lines.splice(i, 1);
    this.emit({ type: 'remove', line });
    this.save();
  }

  // Segunda parte de una frase que cambió de idioma: va justo después de la primera, en su propia línea.
  insertAfter(ref, text, lang) {
    const i = this.lines.indexOf(ref);
    if (i < 0) return this.add(text, lang, false);
    const line = { id: this.nextId++, t: ref.t, lang, text };
    this.lines.splice(i + 1, 0, line);
    line.text = this.shape(text, lang, line);
    this.save();
    this.emit({ type: 'insert', line, after: ref.id });
    return line;
  }

  // instant: el texto ya llega palabra a palabra (Live Captions de Windows) y se muestra sin el efecto de escritura.
  setLive(text, lang, instant = false) {
    // raw: lo que escribió el motor, para compararlo con la corrección de la tarjeta gráfica.
    this.live = text ? { text: this.shape(text, lang), raw: text, lang, instant } : null;
    this.emit({ type: 'live', live: this.live });
  }

  clear() {
    this.lines = [];
    this.live = null;
    this.save();
    this.emit({ type: 'reset' });
  }

  save() {
    if (this.frozen || this._t) return;
    this._t = setTimeout(() => this.flush(), SAVE_MS);
  }

  // Guarda ya, si hay cambios. Una frase aún pendiente se guarda con su texto provisional.
  flush() {
    if (!this._t) return;
    clearTimeout(this._t); this._t = null;
    if (this.frozen) return;
    // Las esperas (traducción, versión definitiva) no se guardan: al recargar no hay ninguna en curso.
    const clean = this.lines.filter((l) => l.text).map(({ trWait, trTries, pending, seg, ...l }) => l);
    try { localStorage.setItem(KEY, JSON.stringify(clean)); } catch (e) {
      // Almacenamiento lleno: se conserva al menos la mitad más reciente.
      try { localStorage.setItem(KEY, JSON.stringify(clean.slice(-Math.ceil(clean.length / 2)))); } catch (e2) { /* bloqueado */ }
    }
  }

  // «Borrar todos los datos»: a partir de aquí no se vuelve a escribir nada (la página se recarga después).
  freeze() { this.frozen = true; clearTimeout(this._t); this._t = null; }

  // withTr: cada frase seguida de su traducción, si la tiene (copiar y descargar con la traducción activada).
  asText(withTr = false) {
    return this.lines.map((l) => (withTr && l.tr ? `${l.text}\n${l.tr}` : l.text)).join('\n');
  }
}
