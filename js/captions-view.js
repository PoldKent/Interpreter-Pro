// Dibuja los subtítulos en un documento (la página o la ventana flotante).
// Reglas para que se pueda seleccionar y copiar sin que nada salte:
//  - cada frase confirmada es un elemento que no se vuelve a tocar;
//  - la línea en vivo va aparte y no se actualiza mientras esté seleccionada;
//  - el desplazamiento automático se pausa si hay texto seleccionado o si el usuario subió a leer.

export class CaptionsView {
  constructor(root, transcript, settings) {
    this.root = root;
    this.doc = root.ownerDocument;
    this.win = this.doc.defaultView;
    this.t = transcript;
    root.classList.add('cap');
    root.innerHTML = '';

    this.scroller = this.el('div', 'cap-scroll');
    this.list = this.el('div', 'cap-lines');
    this.liveEl = this.el('div', 'cap-live');
    this.scroller.append(this.list, this.liveEl);
    this.jump = this.el('button', 'cap-jump');
    this.jump.type = 'button';
    this.jump.textContent = 'Texto nuevo ↓';
    this.jump.hidden = true;
    this.jump.addEventListener('click', () => { this.follow = true; this.toBottom(); this.jump.hidden = true; });
    root.append(this.scroller, this.jump);

    this.follow = true;
    this.pendingLive = null;
    // Revelado del texto en vivo palabra a palabra (fluido, como Live Captions), sin cambiar el modelo.
    this.liveWords = [];
    this.liveShown = 0;
    this.liveLang = '';
    this.liveRaf = null;
    this.liveLast = 0;
    this.rows = new Map(); // id de frase -> elemento
    this.deferred = new Map(); // correcciones esperando a que se quite la selección
    this.scroller.addEventListener('scroll', () => {
      const atBottom = this.distanceFromBottom() < 24;
      if (atBottom) { this.follow = true; this.jump.hidden = true; }
      else if (!this._programmatic) this.follow = false;
    });
    this.doc.addEventListener('selectionchange', () => {
      if (!this.hasSelection()) {
        if (this.pendingLive !== null) { this.renderLive(this.pendingLive); this.pendingLive = null; }
        for (const [id, l] of this.deferred) { if (l) this.updateRow(l); else this.removeRow(id); }
        this.deferred.clear();
        if (this.follow) this.toBottom();
      }
    });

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

  destroy() { this.unsub && this.unsub(); this.ro && this.ro.disconnect(); this.stopTyper(); }

  applySettings(s) {
    const st = this.root.style;
    st.setProperty('--cap-size', s.fontSize + 'px');
    st.setProperty('--cap-line', String(s.lineHeight));
    st.setProperty('--cap-font', s.fontFamily);
    st.setProperty('--cap-fg', s.textColor);
    st.setProperty('--cap-bg', hexToRgba(s.bgColor, s.bgOpacity / 100));
    st.setProperty('--cap-weight', s.bold ? '600' : '400');
    this.root.classList.toggle('cap-hide-tags', !s.showLangTags);
    this.root.classList.toggle('cap-hide-time', !s.showTimes);
    if (this.follow) this.toBottom();
  }

  lineNode(l) {
    const row = this.el('div', 'cap-line');
    row.dataset.lang = l.lang || '';
    if (l.pending) row.classList.add('cap-pending');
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
    row.append(meta, txt);
    return row;
  }

  renderAll() {
    this.rows.clear();
    const frag = this.doc.createDocumentFragment();
    for (const l of this.t.lines) frag.append(this.lineNode(l));
    this.list.replaceChildren(frag);
    this.renderLive(this.t.live);
    this.toBottom();
  }

  // El modelo entrega el texto provisional a ráfagas (un bloque cada ~1,3 s). Para que fluya palabra a palabra
  // como Live Captions, guardamos el texto objetivo y lo vamos descubriendo con un pequeño temporizador.
  renderLive(live) {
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
      // No tocar la línea en vivo mientras esté seleccionada (rompería la selección): se espera.
      const selected = this.selectionIn(this.liveEl);
      if (!selected) {
        const backlog = this.liveWords.length - this.liveShown;
        if (backlog > 0) {
          const now = (this.win.performance || Date).now();
          const interval = backlog >= 10 ? 55 : backlog >= 5 ? 90 : 150;
          if (now - this.liveLast >= interval) {
            this.liveShown = Math.min(this.liveWords.length, this.liveShown + (backlog > 20 ? 3 : backlog > 12 ? 2 : 1));
            this.liveLast = now;
            this.writeLive();
            if (this.follow && !this.hasSelection()) this.toBottom();
          }
        }
      }
      if (this.liveShown < this.liveWords.length || selected) this.liveRaf = this.win.requestAnimationFrame(step);
    };
    this.liveRaf = this.win.requestAnimationFrame(step);
  }

  stopTyper() { if (this.liveRaf != null) { this.win.cancelAnimationFrame(this.liveRaf); this.liveRaf = null; } }

  updateRow(l) {
    const row = this.rows.get(l.id);
    if (!row) return;
    row.dataset.lang = l.lang || '';
    row.classList.toggle('cap-pending', !!l.pending);
    row.querySelector('.cap-tag').textContent = (l.lang || '').toUpperCase();
    row.querySelector('.cap-text').textContent = l.text;
  }

  removeRow(id) {
    const row = this.rows.get(id);
    if (row) row.remove();
    this.rows.delete(id);
  }

  onEvent(ev) {
    if (ev.type === 'reset') { this.renderAll(); return; }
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
      for (let i = 0; i < ev.dropped && this.list.firstChild; i++) this.list.firstChild.remove();
      if (this.rows.size > 6000) for (const [id, r] of this.rows) { if (!r.isConnected) this.rows.delete(id); }
      this.list.append(this.lineNode(ev.line));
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
