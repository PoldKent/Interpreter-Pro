// Dibuja los subtítulos en un documento (la página o la ventana flotante).
// Reglas para que se pueda seleccionar y copiar sin que nada salte:
//  - cada frase confirmada es un elemento que no se vuelve a tocar;
//  - la línea en vivo va aparte y no se actualiza mientras esté seleccionada;
//  - el desplazamiento automático se pausa si hay texto seleccionado o si el usuario subió a leer.
// En la ventana principal (enableHistory) es además el historial: todo lo anterior queda encima, separado por días,
// se puede buscar y, si hay audio grabado, escuchar desde cualquier frase (js/history-ui.js).

import { ui, LOCALE } from './i18n.js';
// Frases dibujadas a la vez. Con miles de frases en la página, cada palabra nueva obligaba al navegador a repasarlas
// todas: en un portátil de 2 núcleos eso le quitaba a los modelos el procesador que necesitan y el texto se retrasaba
// cada vez más. Las anteriores se dibujan al subir, al buscar y al pulsar Ctrl+A o Ctrl+F.
export const WINDOW = 150;

const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const fold = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function dayLabel(t) {
  const d = new Date(t);
  const today = new Date();
  // El día anterior por calendario (restar 24 h falla los días de cambio de hora).
  const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (dayKey(d) === dayKey(today)) return ui('Hoy');
  if (dayKey(d) === dayKey(y)) return ui('Ayer');
  const s = d.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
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
    this.jump.textContent = ui('Texto nuevo ↓');
    this.jump.hidden = true;
    this.jump.addEventListener('click', () => { this.follow = true; this.toBottom(); this.jump.hidden = true; });
    if (only) {
      const head = this.el('div', 'cap-head');
      head.textContent = only === 'en' ? ui('Inglés') : ui('Español');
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
    this.onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || !['a', 'f'].includes((e.key || '').toLowerCase())) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
      if (this.root.offsetParent) this.showOlder(Infinity);
    };
    this.doc.addEventListener('keydown', this.onKey, true);
    this.scroller.addEventListener('scroll', () => {
      if (this.scroller.scrollTop < 400 && !this._programmatic) this.showOlder();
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

  destroy() { this.unsub && this.unsub(); this.ro && this.ro.disconnect(); this.doc.removeEventListener('selectionchange', this.onSelection); this.doc.removeEventListener('keydown', this.onKey, true); this.stopTyper(); }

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
    const had = !!this.query;
    this.query = fold((q || '').trim());
    // La búsqueda recorre todo el historial; al quitarla se vuelve a las últimas frases.
    if (this.query) this.showOlder(Infinity);
    else if (had) this.renderAll();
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
      play.title = ui('Escuchar desde aquí');
      play.setAttribute('aria-label', ui('Escuchar desde aquí'));
      row.append(play, src, tr);
      this.setAudio(row, l);
    } else row.append(src, tr);
    this.setTr(row, l);
    if (this.query) this.filterRow(row);
    return row;
  }

  renderAll() {
    this.rows.clear();
    const { frag, day } = this.block(this.query ? this.t.lines : this.t.lines.slice(-WINDOW));
    this.lastDay = day;
    this.list.replaceChildren(frag);
    if (this.query) this.filter(this.query);
    this.renderLive(this.t.live);
    this.toBottom();
  }

  // Frases seguidas, con el encabezado de cada día.
  block(lines) {
    const frag = this.doc.createDocumentFragment();
    let day = '';
    for (const l of lines) {
      if (this.hist) {
        const k = dayKey(l.t);
        if (k !== day) { frag.append(this.dayNode(l.t)); day = k; }
      }
      frag.append(this.lineNode(l));
    }
    return { frag, day };
  }

  // Dibuja encima las n frases anteriores a la primera dibujada, sin mover lo que se está leyendo.
  showOlder(n = WINDOW) {
    const first = this.list.querySelector('.cap-line');
    if (!first) return;
    const at = this.t.lines.indexOf(first.__line);
    if (at <= 0) return;
    const { frag, day } = this.block(this.t.lines.slice(Math.max(0, at - n), at));
    const top = first.getBoundingClientRect().top;
    const head = this.list.firstElementChild;
    if (head.classList.contains('cap-day') && day === dayKey(first.__line.t)) head.remove();
    this.list.prepend(frag);
    const moved = first.getBoundingClientRect().top - top;
    if (moved) this.scroller.scrollTop += moved;
  }

  dropFirst() {
    const row = this.list.querySelector('.cap-line');
    if (row) this.removeRow(row.__line.id);
  }

  // Mientras se siguen las frases nuevas, las más antiguas dejan de estar dibujadas (siguen en el historial).
  dropOlder() {
    if (this.rows.size <= WINDOW * 2 || this.query || !this.follow || this.hasSelection()) return;
    while (this.rows.size > WINDOW) this.dropFirst();
    this.tidyDays();
  }

  // Quita los días sin frases y deja uno al principio.
  tidyDays() {
    if (!this.hist) return;
    const day = (e) => e && e.classList.contains('cap-day');
    while (day(this.list.firstElementChild) && (!this.list.firstElementChild.nextElementSibling || day(this.list.firstElementChild.nextElementSibling))) this.list.firstElementChild.remove();
    const first = this.list.firstElementChild;
    if (first && !day(first)) this.list.prepend(this.dayNode(first.__line.t));
  }

  // El modelo entrega el texto provisional a ráfagas (un bloque cada ~1,3 s). Para que fluya palabra a palabra
  // como Live Captions, guardamos el texto objetivo y lo vamos descubriendo con un pequeño temporizador.
  // Sin texto en vivo: los subtítulos ya se ven en otra ventana y aquí solo quedan las frases terminadas.
  setQuiet(on) {
    if (!!this.quiet === on) return;
    this.quiet = on;
    this.renderLive(this.t.live);
    if (this.follow) this.toBottom();
  }

  renderLive(live) {
    this.pendingLive = undefined;
    if (this.quiet) live = null;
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
    const clock = () => (this.win.performance || Date).now();
    const wait = (n) => (n >= 10 ? 55 : n >= 5 ? 90 : 150); // ms por palabra, según cuántas esperan
    this.liveLast = Math.max(this.liveLast, clock() - 150); // el tiempo sin palabras por mostrar no cuenta
    const step = () => {
      this.liveRaf = null;
      // No tocar la línea en vivo mientras esté seleccionada (rompería la selección): sigue en onSelection.
      if (this.selectionIn(this.liveEl)) return;
      const backlog = this.liveWords.length - this.liveShown;
      if (backlog <= 0) return;
      const now = clock();
      const interval = wait(backlog);
      if (now - this.liveLast >= interval) {
        // Si la pantalla va lenta (pocos fotogramas por segundo), salen juntas las palabras que ya tocaban.
        const due = Math.floor((now - this.liveLast) / interval);
        this.liveShown = Math.min(this.liveWords.length, this.liveShown + due * (backlog > 20 ? 3 : backlog > 12 ? 2 : 1));
        this.liveLast = now;
        this.writeLive();
        if (this.follow && !this.hasSelection()) this.toBottom();
      }
      if (this.liveShown < this.liveWords.length) next();
    };
    // Un aviso por palabra, no uno por fotograma: comprobarlo 60 veces por segundo obligaba a redibujar para nada.
    const next = () => {
      const left = this.liveWords.length - this.liveShown;
      this.liveRaf = this.win.setTimeout(step, Math.max(0, wait(left) - (clock() - this.liveLast)));
    };
    next();
  }

  stopTyper() { if (this.liveRaf != null) { this.win.clearTimeout(this.liveRaf); this.liveRaf = null; } }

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
      // Si la frase anterior no está dibujada, esta tampoco: las dos saldrán al subir.
      const prev = this.rows.get(ev.after);
      if (prev) prev.after(this.lineNode(ev.line));
    } else if (ev.type === 'add') {
      // Las frases que el historial descartó por antiguas, si estaban dibujadas, se quitan (y su día, si quedó vacío).
      if (ev.dropped) {
        while (this.rows.size > this.t.lines.length - 1) this.dropFirst();
        this.tidyDays();
      }
      this.dropOlder();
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
    else if (ev.type !== 'live' || (ev.live && ev.live.text)) this.jump.hidden = false; // sin texto no hay nada nuevo que ver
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
