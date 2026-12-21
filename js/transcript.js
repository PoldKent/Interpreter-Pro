// Historial de subtítulos: frases confirmadas (solo cambian si llega una corrección) y una línea en vivo aparte.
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
    return line;
  }

  // Frase cerrada cuyo texto definitivo aún se está calculando: se muestra ya con el texto provisional
  // y se corrige en su sitio cuando llega la versión final (por ejemplo, la de Whisper).
  addPending(seg, text, lang) {
    const line = { id: this.nextId++, t: Date.now(), lang, text, seg, pending: true };
    this.lines.push(line);
    this.live = null;
    this.emit({ type: 'add', line, dropped: 0, clearLive: true });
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
      this.lines.splice(this.lines.indexOf(line), 1);
      this.emit({ type: 'remove', line });
    } else {
      line.text = text; line.lang = lang;
      this.emit({ type: 'update', line });
    }
    this.save();
  }

  // Cambia el texto de una frase en su sitio, aún pendiente (versión de Kroko a la espera de la corrección) o ya
  // confirmada (corrección de la tarjeta gráfica que llegó después). La ventana no la toca mientras esté seleccionada.
  revise(line, text, lang) {
    line.text = text; line.lang = lang;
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
    this.save();
    this.emit({ type: 'insert', line, after: ref.id });
    return line;
  }

  // instant: el texto ya llega palabra a palabra (Live Captions de Windows) y se muestra sin el efecto de escritura.
  setLive(text, lang, instant = false) {
    this.live = text ? { text, lang, instant } : null;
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
      // Las esperas de la traducción no se guardan: al recargar no hay ninguna en curso.
      try { localStorage.setItem(KEY, JSON.stringify(this.lines.filter((l) => !l.pending), (k, v) => (k === 'trWait' || k === 'trTries' ? undefined : v))); } catch (e) { /* lleno o bloqueado */ }
    }, 300);
  }

  // withTr: cada frase seguida de su traducción, si la tiene (copiar y descargar con la traducción activada).
  asText(withTr = false) {
    return this.lines.map((l) => (withTr && l.tr ? `${l.text}\n${l.tr}` : l.text)).join('\n');
  }
}
