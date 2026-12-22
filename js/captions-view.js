// Dibuja los subtítulos en un documento (la página o la ventana flotante).
// Reglas para que se pueda seleccionar y copiar sin que nada salte:
//  - cada frase confirmada es un elemento que no se vuelve a tocar;
//  - la línea en vivo va aparte y no se actualiza mientras esté seleccionada;
//  - el desplazamiento automático se pausa si hay texto seleccionado o si el usuario subió a leer.
// En la ventana principal (enableHistory) es además el historial: todo lo anterior queda encima, separado por días,
// se puede buscar y, si hay audio grabado, escuchar desde cualquier frase (js/history-ui.js).

const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const fold = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function dayLabel(t) {
  const d = new Date(t);
  const today = new Date();
  // El día anterior por calendario (restar 24 h falla los días de cambio de hora).
  const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (dayKey(d) === dayKey(today)) return 'Hoy';
  if (dayKey(d) === dayKey(y)) return 'Ayer';
  const s = d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Inglés y español por separado (Ajustes › Subtítulos). Con un solo idioma elegido no hay nada que separar.
export const splitLangs = (s) => s.lang === 'auto' && (s.langView === 'cols' || s.langView === 'windows');

export class CaptionsView {
  // only: 'en' o 'es' para mostrar un solo idioma (columnas y ventanas separadas): las frases dichas en ese idioma y,
  // con la traducción activada, la traducción de las del otro. Vacío: todo junto.
  constructor(root, transcript, settings, only = '') {
    this.root = root;
    this.only = only;
    this.doc = root.ownerDocument;
    this.win = this.doc.defaultView;
    this.t = transcript;
    root.classList.add('cap');
    root.innerHTML = '';
    if (only) root.dataset.only = only; else delete root.dataset.only;

    this.scroller = this.el('div', 'cap-scroll');
    this.list = this.el('div', 'cap-lines');
    this.liveEl = this.el('div', 'cap-live');
    this.scroller.append(this.list, this.liveEl);
    this.jump = this.el('button', 'cap-jump');
    this.jump.type = 'button';
    this.jump.textContent = 'Texto nuevo ↓';
    this.jump.hidden = true;
    this.jump.addEventListener('click', () => { this.follow = true; this.toBottom(); this.jump.hidden = true; });
    if (only) {
      const head = this.el('div', 'cap-head');
      head.textContent = only === 'en' ? 'Inglés' : 'Español';
      root.append(head);
    }
    root.append(this.scroller, this.jump);

    this.follow = true;
    this.pendingLive = undefined; // línea en vivo que espera a que se quite la selección (null = vaciarla)
    // Revelado del texto en vivo palabra a palabra (fluido, como Live Captions), sin cambiar el modelo.
    this.liveWords = [];
    this.liveShown = 0;
    this.liveLang = '';
    this.liveRaf = null;
    this.liveLast = 0;
    this.rows = new Map(); // id de frase -> elemento
    this.hist = null;   // { hasAudio(line), onPlay(line) } en la ventana principal
    this.query = '';    // búsqueda activa (texto ya normalizado)
    this.lastDay = '';
    this.deferred = new Map(); // correcciones esperando a que se quite la selección
    this.scroller.addEventListener('scroll', () => {
      const atBottom = this.distanceFromBottom() < 24;
      if (atBottom) { this.follow = true; this.jump.hidden = true; }
      else if (!this._programmatic) this.follow = false;
    });
    this.onSelection = () => {
      // La línea en vivo se pone al día en cuanto ella misma deja de estar seleccionada.
      if (!this.selectionIn(this.liveEl)) {
        if (this.pendingLive !== undefined) this.renderLive(this.pendingLive);
        else if (this.liveShown < this.liveWords.length) this.ensureTyper();
      }
      if (!this.hasSelection()) {
        for (const [id, l] of this.deferred) { if (l) this.updateRow(l); else this.removeRow(id); }
        this.deferred.clear();
        if (this.follow) this.toBottom();
      }
    };
    this.doc.addEventListener('selectionchange', this.onSelection);

    // Si cambia el tamaño (ventana redimensionada, letra más grande, estilos recién cargados), seguimos al final.
    if (this.win.ResizeObserver) {
      this.ro = new this.win.ResizeObserver(() => { if (this.follow && !this.hasSelection()) this.toBottom(); });
      this.ro.observe(this.scroller);
      this.ro.observe(this.list);
    }

    this.applySettings(settings);
    this.renderAll();
    this.unsub = transcript.subscribe((ev) => this.onEvent(ev));
  }

  el(tag, cls) { const e = this.doc.createElement(tag); if (cls) e.className = cls; return e; }

  destroy() { this.unsub && this.unsub(); this.ro && this.ro.disconnect(); this.doc.removeEventListener('selectionchange', this.onSelection); this.stopTyper(); }

  applySettings(s) {
    const st = this.root.style;
    st.setProperty('--cap-size', s.fontSize + 'px');
    st.setProperty('--cap-line', String(s.lineHeight));
    st.setProperty('--cap-font', s.fontFamily);
    st.setProperty('--cap-fg', s.textColor);
    st.setProperty('--cap-bg', hexToRgba(s.bgColor, s.bgOpacity / 100));
    st.setProperty('--cap-weight', s.bold ? '600' : '400');
    st.setProperty('--cap-tr', ((Number(s.trScale) || 78) / 100) + 'em');
    this.root.classList.toggle('cap-hide-tags', !s.showLangTags);
    this.root.classList.toggle('cap-hide-time', !s.showTimes);
    // Traducción: activada o no, y cómo se muestra (debajo, en dos columnas o solo la traducción).
    this.root.classList.toggle('cap-tr-on', !!s.translate);
    // Inglés y español en columnas: cada idioma tiene la suya, así que el diseño de la traducción no se aplica.
    const split = splitLangs(s);
    this.root.classList.toggle('cap-lv-cols', split && !this.only);
    for (const v of ['below', 'cols', 'only']) this.root.classList.toggle(`cap-trv-${v}`, !split && !this.only && (s.trView || 'below') === v);
    if (this.follow) this.toBottom();
  }

  // Convierte esta vista en el historial continuo: días, búsqueda y audio de las grabaciones.
  enableHistory(hooks) {
    this.hist = hooks;
    this.root.classList.add('cap-history');
    this.list.addEventListener('click', (e) => {
      const b = e.target.closest('.cap-play');
      if (!b || b.disabled) return;
      const row = b.closest('.cap-line');
      if (row && row.__line && this.hist) this.hist.onPlay(row.__line);
    });
    this.renderAll();
  }

  dayNode(t) {
    const h = this.el('div', 'cap-day');
    h.textContent = dayLabel(t);
    return h;
  }

  setAudio(row, l) {
    if (!this.hist) return;
    const has = !!this.hist.hasAudio(l);
    row.classList.toggle('cap-audio', has);
    const b = row.querySelector('.cap-play');
    if (b) { b.disabled = !has; b.hidden = !has; }
  }

  // Vuelve a comprobar qué frases tienen audio (al crear, borrar o terminar una grabación).
  refreshAudio() { for (const row of this.rows.values()) if (row.__line) this.setAudio(row, row.__line); }

  // Frases con su elemento, en orden (para resaltar la que suena).
  entries() { return [...this.rows.values()].filter((r) => r.isConnected && r.__line).map((row) => ({ row, line: row.__line })); }

  // Búsqueda sin tildes ni mayúsculas: solo quedan a la vista las frases que contienen el texto (y su día).
  filter(q) {
    this.query = fold((q || '').trim());
    let shown = 0;
    let header = null;
    let headerHas = false;
    for (const el of this.list.children) {
      if (el.classList.contains('cap-day')) {
        if (header) header.hidden = !headerHas;
        header = el; headerHas = false;
      } else if (el.classList.contains('cap-line')) {
        this.filterRow(el);
        if (!el.hidden) { shown++; headerHas = true; }
      }
    }
    if (header) header.hidden = !headerHas;
    this.liveEl.hidden = !!this.query;
    if (!this.query) { this.follow = true; this.toBottom(); }
    return shown;
  }

  filterRow(row) {
    if (!this.query) { row.hidden = false; return; }
    const tr = row.querySelector('.cap-tr');
    row.hidden = !fold(row.querySelector('.cap-text').textContent + ' ' + (tr ? tr.textContent : '')).includes(this.query);
  }

  lineNode(l) {
    const row = this.el('div', 'cap-line');
    row.dataset.lang = l.lang || '';
    if (l.pending) row.classList.add('cap-pending');
    row.__line = l;
    this.rows.set(l.id, row);
    const meta = this.el('span', 'cap-meta');
    meta.setAttribute('aria-hidden', 'true');
    const time = this.el('span', 'cap-time');
    const d = new Date(l.t);
    time.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const tag = this.el('span', 'cap-tag');
    tag.textContent = (l.lang || '').toUpperCase();
    meta.append(time, tag);
    const txt = this.el('span', 'cap-text');
    txt.textContent = l.text;
    // Original (etiqueta + texto) y, aparte, su traducción: así cada diseño (debajo, columnas, solo la traducción)
    // se resuelve con estilos, sin rehacer las frases.
    const src = this.el('span', 'cap-src');
    src.append(meta, txt);
    const tr = this.el('span', 'cap-tr');
    if (this.hist) {
      // Botón para escuchar la grabación desde esta frase (solo si hay audio grabado de ese momento).
      const play = this.el('button', 'cap-play');
      play.type = 'button';
      play.tabIndex = -1;
      play.textContent = '▶';
      play.title = 'Escuchar desde aquí';
      play.setAttribute('aria-label', 'Escuchar desde aquí');
      row.append(play, src, tr);
      this.setAudio(row, l);
    } else row.append(src, tr);
    this.setTr(row, l);
    if (this.query) this.filterRow(row);
    return row;
  }

  renderAll() {
    this.rows.clear();
    const frag = this.doc.createDocumentFragment();
    this.lastDay = '';
    for (const l of this.t.lines) {
      if (this.hist) {
        const k = dayKey(l.t);
        if (k !== this.lastDay) { frag.append(this.dayNode(l.t)); this.lastDay = k; }
      }
      frag.append(this.lineNode(l));
    }
    this.list.replaceChildren(frag);
    if (this.query) this.filter(this.query);
    this.renderLive(this.t.live);
    this.toBottom();
  }

  // El modelo entrega el texto provisional a ráfagas (un bloque cada ~1,3 s). Para que fluya palabra a palabra
  // como Live Captions, guardamos el texto objetivo y lo vamos descubriendo con un pequeño temporizador.
  renderLive(live) {
    this.pendingLive = undefined;
    if (this.only && live && live.lang && live.lang !== this.only) live = null;
    if (!live || !live.text) {
      this.stopTyper();
      this.liveWords = []; this.liveShown = 0; this.liveLang = '';
      this.liveEl.textContent = ''; this.liveEl.dataset.lang = '';
      this.liveEl.classList.remove('cap-live-on');
      return;
    }
    const words = live.text.split(/\s+/).filter(Boolean);
    this.liveLang = live.lang || '';
    // Si el bloque nuevo acorta o corrige lo ya mostrado, no revelamos de más.
    if (this.liveShown > words.length) this.liveShown = words.length;
    // Texto que ya llega palabra a palabra (Live Captions de Windows): se muestra al momento, sin esperar al efecto.
    if (live.instant) this.liveShown = words.length;
    this.liveWords = words;
    // Refleja al instante las correcciones del tramo ya visible (mismas palabras, sin salto); el resto fluye.
    if (!this.selectionIn(this.liveEl)) this.writeLive();
    this.ensureTyper();
  }

  writeLive() {
    this.liveEl.dataset.lang = this.liveLang;
    this.liveEl.classList.toggle('cap-live-on', this.liveShown > 0);
    this.liveEl.textContent = this.liveWords.slice(0, this.liveShown).join(' ');
  }

  ensureTyper() {
    if (this.liveRaf != null) return;
    const step = () => {
      this.liveRaf = null;
      // No tocar la línea en vivo mientras esté seleccionada (rompería la selección): sigue en onSelection.
      if (this.selectionIn(this.liveEl)) return;
      const backlog = this.liveWords.length - this.liveShown;
      if (backlog <= 0) return;
      const now = (this.win.performance || Date).now();
      const interval = backlog >= 10 ? 55 : backlog >= 5 ? 90 : 150;
      if (now - this.liveLast >= interval) {
        this.liveShown = Math.min(this.liveWords.length, this.liveShown + (backlog > 20 ? 3 : backlog > 12 ? 2 : 1));
        this.liveLast = now;
        this.writeLive();
        if (this.follow && !this.hasSelection()) this.toBottom();
      }
      if (this.liveShown < this.liveWords.length) this.liveRaf = this.win.requestAnimationFrame(step);
    };
    this.liveRaf = this.win.requestAnimationFrame(step);
  }

  stopTyper() { if (this.liveRaf != null) { this.win.cancelAnimationFrame(this.liveRaf); this.liveRaf = null; } }

  updateRow(l) {
    const row = this.rows.get(l.id);
    if (!row) return;
    row.dataset.lang = l.lang || '';
    row.classList.toggle('cap-pending', !!l.pending);
    row.__line = l;
    row.querySelector('.cap-tag').textContent = (l.lang || '').toUpperCase();
    row.querySelector('.cap-text').textContent = l.text;
    this.setTr(row, l);
    this.setAudio(row, l);
    if (this.query) this.filterRow(row);
  }

  // Traducción de la frase: la definitiva, una franja animada mientras llega, o la anterior atenuada mientras se
  // traduce de nuevo una frase corregida (así no parpadea).
  setTr(row, l) {
    const el = row.querySelector('.cap-tr');
    if (!el) return;
    const has = !!l.tr;
    if (el.textContent !== (l.tr || '')) el.textContent = l.tr || '';
    el.lang = l.lang === 'en' ? 'es' : l.lang === 'es' ? 'en' : '';
    row.classList.toggle('has-tr', has);
    row.classList.toggle('tr-wait', !has && !!l.trWait);
    row.classList.toggle('tr-stale', has && !!l.trWait);
  }

  removeRow(id) {
    const row = this.rows.get(id);
    if (row) row.remove();
    this.rows.delete(id);
  }

  onEvent(ev) {
    if (ev.type === 'reset') { this.renderAll(); return; }
    if (ev.type === 'tr') {
      const row = this.rows.get(ev.line.id);
      if (!row) return;
      if (this.selectionIn(row)) { this.deferred.set(ev.line.id, ev.line); return; }
      this.setTr(row, ev.line);
      if (this.follow && !this.hasSelection()) this.toBottom();
      return;
    }
    if (ev.type === 'update' || ev.type === 'remove') {
      const row = this.rows.get(ev.line.id);
      if (!row) return;
      // Corregir o quitar una frase seleccionada rompería la selección: se espera a que se suelte
      // (null = quitarla).
      if (this.selectionIn(row)) { this.deferred.set(ev.line.id, ev.type === 'update' ? ev.line : null); return; }
      if (ev.type === 'remove') this.removeRow(ev.line.id); else this.updateRow(ev.line);
      if (this.follow && !this.hasSelection()) this.toBottom();
      return;
    }
    if (ev.type === 'insert') {
      const prev = this.rows.get(ev.after);
      if (prev && prev.isConnected) prev.after(this.lineNode(ev.line)); else this.list.append(this.lineNode(ev.line));
    } else if (ev.type === 'add') {
      for (let i = 0; i < ev.dropped; i++) {
        const first = this.list.querySelector('.cap-line');
        if (!first) break;
        first.remove();
      }
      // Un día que se quedó sin frases (por las que se descartaron) también se quita.
      while (this.list.firstChild && this.list.firstChild.classList && this.list.firstChild.classList.contains('cap-day')
        && (!this.list.firstChild.nextSibling || this.list.firstChild.nextSibling.classList.contains('cap-day'))) this.list.firstChild.remove();
      if (this.rows.size > 6000) for (const [id, r] of this.rows) { if (!r.isConnected) this.rows.delete(id); }
      let newDay = null;
      if (this.hist) {
        const k = dayKey(ev.line.t);
        if (k !== this.lastDay) { newDay = this.dayNode(ev.line.t); this.list.append(newDay); this.lastDay = k; }
      }
      const row = this.lineNode(ev.line);
      this.list.append(row);
      // Con una búsqueda activa, el día se ve solo si tiene alguna frase que coincida.
      if (this.hist && this.query) {
        let h = row.previousElementSibling;
        while (h && !h.classList.contains('cap-day')) h = h.previousElementSibling;
        if (h && !row.hidden) h.hidden = false;
        else if (h && h === newDay) h.hidden = true;
      }
      if (ev.clearLive) { if (this.selectionIn(this.liveEl)) this.pendingLive = null; else this.renderLive(null); }
    } else if (ev.type === 'live') {
      if (this.selectionIn(this.liveEl)) { this.pendingLive = ev.live; return; }
      this.renderLive(ev.live);
    }
    if (this.follow && !this.hasSelection()) this.toBottom();
    else if (!this.follow || this.hasSelection()) this.jump.hidden = false;
  }

  hasSelection() {
    const sel = this.doc.getSelection();
    return !!(sel && !sel.isCollapsed && sel.rangeCount && this.root.contains(sel.getRangeAt(0).commonAncestorContainer));
  }

  selectionIn(node) {
    const sel = this.doc.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return false;
    return sel.getRangeAt(0).intersectsNode(node);
  }

  distanceFromBottom() {
    const s = this.scroller;
    return s.scrollHeight - s.scrollTop - s.clientHeight;
  }

  toBottom() {
    this._programmatic = true;
    this.scroller.scrollTop = this.scroller.scrollHeight;
    this.win.requestAnimationFrame(() => { this._programmatic = false; });
  }
}

export function hexToRgba(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
