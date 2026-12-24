// Historial, en la misma vista que los subtítulos. «Todo el texto» es la propia vista de subtítulos (CaptionsView
// con enableHistory): el texto en vivo sigue debajo de todo lo anterior, separado por días. En la lista plegable de
// la izquierda están además las grabaciones del modo Manual; al elegir una, su texto ocupa el lugar de los
// subtítulos hasta volver a «Todo el texto». El texto se selecciona y se copia como cualquier otro. Si la frase
// tiene audio grabado, al seleccionarla (o al pulsar ▶ o su hora) se puede escuchar desde ese punto, y la frase
// que suena queda resaltada.

import { ui, LOCALE } from './i18n.js';
import { copyText } from './clipboard.js';
import { audioPos, deleteTextSessions, hourOf, listSessions, getSession, getAudio, saveSession, deleteSession, storageInfo, fmtDuration, fmtBytes, sessionText, extOf } from './sessions.js';

const ALL = 'all';
const PREROLL = 0.8; // segundos de audio antes del comienzo calculado de la frase, para no cortar la primera palabra
const fold = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const hhmm = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// transcript: historial continuo. active(): registro en curso, o el último si aún recibe la frase final tras Detener. older(): el anterior a
// ese, que también puede recibir una frase tardía.
// split(): cierra el registro en curso y sigue en otro.
// captions: la vista de subtítulos de la ventana principal, que muestra «Todo el texto».
export function initHistoryUI({ $, transcript, captions, download, isRecording, active = () => null, older = () => null, settings, isVisible, openSettings, split = async () => {} }) {
  const box = $('hist-lines'); // texto de una grabación
  const capRoot = captions.root;
  const main = box.closest('.hist-main');
  const audio = $('hp-audio');
  const listen = $('hist-listen');

  let selected = ALL; // ALL o el id de una grabación
  let session = null; // grabación elegida (objeto guardado)
  let sessions = [];
  const rows = new Map(); // id de frase -> { row, line }
  let loaded = null; // { id, url, stale } audio cargado en el reproductor
  let timeline = []; // [{ offset, row }] de la grabación cargada, para resaltar la frase que suena
  let playingRow = null;

  const isText = (s) => !!s && s.kind === 'text';
  const phrases = (n) => `${n} ${n === 1 ? ui('frase') : ui('frases')}`;

  // ---------- Lista de la izquierda ----------
  async function refresh() {
    try { sessions = await listSessions(); } catch (e) { console.warn('Sin acceso a las grabaciones:', e); sessions = []; }
    if (selected !== ALL && !sessions.some((s) => s.id === selected)) { selected = ALL; session = null; }
    renderList();
    if (selected === ALL) captions.refreshAudio(); else markAudioRows();
    showTip();
    const info = await storageInfo();
    $('hist-storage').textContent = info.quota && sessions.length
      ? ui`Registros: ${fmtBytes(sessions.reduce((n, s) => n + (s.bytes || 0), 0))}. Espacio disponible en este equipo: ${fmtBytes(Math.max(0, info.quota - info.usage))}.${info.persisted ? '' : ui(' Si el disco se llena, el navegador podría borrar los datos: descargue los registros importantes.')}`
      : '';
  }

  function item(id, title, sub, opts = {}) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hist-item';
    b.dataset.id = id;
    b.setAttribute('aria-current', String(selected === id));
    const t = document.createElement('span');
    t.className = 'hi-title';
    const name = document.createElement('span');
    name.className = 'hi-name';
    name.textContent = title;
    t.append(name);
    if (opts.live) { const dot = document.createElement('span'); dot.className = 'hi-live'; dot.textContent = opts.live; t.append(dot); }
    const s = document.createElement('span');
    s.className = 'hi-sub';
    s.textContent = sub;
    b.append(t, s);
    b.addEventListener('click', () => select(id));
    li.append(b);
    return li;
  }

  function renderList() {
    const list = $('hist-list');
    list.replaceChildren();
    const n = transcript.lines.length;
    list.append(item(ALL, ui('Todo el texto'), n ? `${n} ${n === 1 ? ui('frase') : ui('frases')}` : ui('Sin texto todavía')));
    const r = active();
    if (isRecording()) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button'; b.id = 'hist-new'; b.className = 'tool';
      b.textContent = ui('＋ Nuevo registro');
      b.title = ui('Cierra el registro actual y sigue escuchando en otro. Útil entre dos llamadas seguidas.');
      b.addEventListener('click', () => { b.disabled = true; split().finally(() => { b.disabled = false; }); });
      li.append(b);
      list.append(li);
    }
    if (sessions.length) {
      const h = document.createElement('li');
      h.className = 'hist-group';
      h.textContent = ui('Registro');
      list.append(h);
    }
    for (const s of sessions) {
      const live = isRecording() && r && r.id === s.id;
      const d = new Date(s.start);
      const when = d.toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      list.append(item(s.id, s.name, `${when} · ${isText(s) ? phrases(live ? r.lines.size : s.lines.length) : `${fmtDuration(audioPos(s, s.end))}${s.hasAudio ? '' : ui(' · sin audio')}`}`, { live: live && (r.text ? ui('En curso') : ui('Grabando')) }));
    }
  }

  let picked = 0; // si se elige otra cosa mientras se lee un registro, gana lo último
  async function select(id) {
    const n = ++picked;
    del.dataset.confirm = 'false'; // la confirmación era para lo que se veía antes
    if (id !== ALL) {
      const s = await getSession(id);
      if (n !== picked) return;
      if (!s) { refresh(); return; }
      session = s;
    } else session = null;
    selected = id;
    for (const b of $('hist-list').querySelectorAll('.hist-item')) b.setAttribute('aria-current', String(b.dataset.id === id));
    box.hidden = id === ALL;
    capRoot.hidden = id !== ALL;
    renderHead();
    renderLines();
    if (id === ALL) captions.toBottom(); else toBottom();
  }

  // ---------- Cabecera: nombre, datos y acciones ----------
  // Un botón a la vista para borrar lo que se ve; pide un segundo clic.
  const del = $('hist-delete');
  const delText = del.querySelector('.lbl');
  const delLabel = () => (selected === ALL ? ui('Limpiar historial') : ui('Borrar registro'));
  function renderHead() {
    const rec = selected !== ALL && session;
    $('hist-heading').hidden = !!rec;
    $('hist-name').hidden = !rec;
    $('hist-all').hidden = !rec;
    $('hist-dl-audio').hidden = !(rec && session.hasAudio);
    if (del.dataset.confirm !== 'true') delText.textContent = delLabel();
    if (rec) {
      $('hist-name').value = session.name;
      const d = new Date(session.start);
      $('hist-meta').textContent = `${d.toLocaleString(LOCALE, { dateStyle: 'long', timeStyle: 'short' })} · ${isText(session) ? phrases(linesOf().length) : fmtDuration(audioPos(session, session.end))}${isText(session) ? '' : session.hasAudio ? ` · ${fmtBytes(session.bytes)}` : ui(' · sin audio')}${session.stereo ? ui(' · micrófono a la izquierda y sonido del equipo a la derecha') : ''}`;
    } else {
      showCount();
    }
    showTip();
  }

  function showTip() {
    const tip = $('hist-tip');
    const anyAudio = sessions.some((s) => s.hasAudio);
    tip.replaceChildren();
    if (selected !== ALL && session && session.hasAudio) {
      tip.textContent = ui('Seleccione una frase, o pulse su hora, para escuchar el audio desde ese punto.');
    } else if (selected === ALL) {
      // Debajo de los subtítulos, solo lo útil: cómo escuchar lo grabado.
      tip.textContent = anyAudio ? ui('Las frases con ▶ tienen audio: pulse ▶, o seleccione la frase, para escucharlas.') : '';
    } else if (settings.historyMode !== 'manual') {
      tip.append(ui('Para poder escuchar el audio de cada frase, elija «El texto y el audio» en la barra superior o en '));
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'inline-link';
      b.textContent = ui('Ajustes › Historial');
      b.addEventListener('click', () => openSettings && openSettings());
      tip.append(b, ui(' («El texto y el audio»).'));
    } else tip.textContent = ui('Este registro no contiene audio.');
  }

  function showCount() {
    if (selected !== ALL) return;
    const n = transcript.lines.length;
    $('hist-meta').textContent = n ? ui`${n} ${n === 1 ? ui('frase') : ui('frases')} guardadas en este equipo` : '';
  }

  // ---------- Frases ----------
  function linesOf() {
    if (selected === ALL) return transcript.lines;
    const r = active();
    if (r && r.id === selected && r.lines) return [...r.lines.values()].sort((a, b) => a.offset - b.offset);
    return session ? session.lines : [];
  }

  // Grabación con audio que contiene el momento t (milisegundos), para las frases de «Todo el texto».
  // Primero la que contiene t de verdad; el margen (1 s antes, 2 s después) solo decide si ninguna lo contiene,
  // para que una frase en el borde entre dos grabaciones seguidas no quede enlazada con la anterior.
  function sessionAt(t) {
    const r = active();
    let near = null;
    for (const s of sessions) {
      if (!s.hasAudio && !(r && r.id === s.id && r.rec)) continue;
      const end = r && r.id === s.id ? Infinity : s.end;
      if (t >= s.start && t <= end) return s;
      if (!near && t >= s.start - 1000 && t <= end + 2000) near = s;
    }
    return near;
  }

  function rowNode(line, idx) {
    const row = document.createElement('div');
    row.className = 'h-row';
    row.dataset.lang = line.lang || '';
    if (line.pending) row.classList.add('h-pending');
    const meta = document.createElement('span');
    meta.className = 'h-meta';
    const at = document.createElement('button');
    at.type = 'button';
    at.className = 'h-at';
    at.tabIndex = -1;
    const tag = document.createElement('span');
    tag.className = 'h-tag';
    tag.textContent = (line.lang || '').toUpperCase();
    meta.append(at, tag);
    const txt = document.createElement('span');
    txt.className = 'h-text';
    txt.textContent = line.text;
    if (settings.translate && line.tr) { const tr = document.createElement('span'); tr.className = 'h-tr'; tr.textContent = line.tr; txt.append(tr); }
    row.append(meta, txt);
    const key = selected === ALL ? line.id : `r${idx}`;
    rows.set(key, { row, line });
    row.dataset.key = String(key);
    setRowAudio(row, line);
    return row;
  }

  function setRowAudio(row, line) {
    const at = row.querySelector('.h-at');
    let has;
    if (selected === ALL) {
      has = !!sessionAt(line.start || line.t);
      at.textContent = hhmm(line.t);
    } else {
      has = !!(session && session.hasAudio) || !!(active() && active().id === selected && active().rec && isRecording());
      at.textContent = isText(session) ? hourOf(line.t) : fmtDuration(line.offset);
    }
    row.classList.toggle('h-audio', has);
    at.disabled = !has;
    at.title = has ? ui('Escuchar desde aquí') : '';
  }

  function markAudioRows() { for (const { row, line } of rows.values()) setRowAudio(row, line); }

  // Texto de una grabación (el de «Todo el texto» lo dibuja la vista de subtítulos).
  function renderLines() {
    rows.clear();
    hideListen();
    if (selected === ALL) {
      box.replaceChildren();
      applySearch();
      buildTimeline();
      renderHead();
      return;
    }
    const frag = document.createDocumentFragment();
    const lines = linesOf();
    for (const [i, l] of lines.entries()) frag.append(rowNode(l, i));
    box.replaceChildren(frag);
    if (!lines.length) {
      const p = document.createElement('p');
      p.className = 'h-empty';
      p.textContent = ui('Este registro no contiene texto.');
      box.append(p);
    }
    applySearch();
    buildTimeline();
    renderHead();
  }

  // ---------- Cambios en vivo de «Todo el texto» ----------
  const hasSelection = () => {
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return false;
    const c = sel.getRangeAt(0).commonAncestorContainer;
    return box.contains(c) || capRoot.contains(c);
  };
  const nearBottom = () => box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  function toBottom() { box.scrollTop = box.scrollHeight; }

  let liveTimer = 0;
  transcript.subscribe((ev) => {
    if (ev.type === 'live') return;
    $('hist-count').textContent = transcript.lines.length ? String(transcript.lines.length) : '';
    // La grabación en curso se vuelve a dibujar cada poco (sin tocar una selección).
    const r = active();
    if (selected !== ALL && r && r.id === selected) {
      clearTimeout(liveTimer);
      liveTimer = setTimeout(function again() {
        if (!isVisible() || selected === ALL) return;
        if (hasSelection()) { liveTimer = setTimeout(again, 1000); return; }
        const keep = nearBottom();
        renderLines();
        if (keep) toBottom();
      }, 600);
      return;
    }
    // «Todo el texto» lo actualiza la vista de subtítulos; aquí solo cambian los contadores.
    if (ev.type === 'add' || ev.type === 'remove' || ev.type === 'reset') {
      const first = $('hist-list').querySelector('.hist-item .hi-sub');
      if (first) { const n = transcript.lines.length; first.textContent = n ? `${n} ${n === 1 ? ui('frase') : ui('frases')}` : ui('Sin texto todavía'); }
      showCount();
    }
    // Con una frase sonando en «Todo el texto», la lista de lo que sigue se rehace si cambian las frases (después
    // de que la vista de subtítulos las haya puesto en pantalla).
    if (playingRow && selected === ALL && ['reset', 'add', 'insert', 'remove'].includes(ev.type)) {
      setTimeout(() => { if (playingRow && selected === ALL) buildTimeline(); }, 0);
    }
  });

  // ---------- Búsqueda ----------
  let query = '';
  function filterRow(row) {
    if (!query) { row.hidden = false; return; }
    row.hidden = !fold(row.querySelector('.h-text').textContent).includes(query);
  }
  function applySearch() {
    query = fold($('hist-search').value.trim());
    let shown = 0;
    if (selected === ALL) {
      shown = captions.filter($('hist-search').value);
      const out = $('hist-found');
      out.hidden = !query;
      out.textContent = query ? (shown ? `${shown} ${shown === 1 ? ui('frase encontrada') : ui('frases encontradas')}` : ui('No se encontró ninguna frase.')) : '';
      return;
    }
    for (const el of box.querySelectorAll('.h-row')) {
      filterRow(el);
      if (!el.hidden) shown++;
    }
    const out = $('hist-found');
    out.hidden = !query;
    out.textContent = query ? (shown ? `${shown} ${shown === 1 ? ui('frase encontrada') : ui('frases encontradas')}` : ui('No se encontró ninguna frase.')) : '';
  }
  $('hist-search').addEventListener('input', () => { applySearch(); hideListen(); });

  // ---------- Audio ----------
  async function loadAudio(s) {
    const r = active();
    const live = r && r.id === s.id;
    if (loaded && loaded.id === s.id && !(live && loaded.stale)) return;
    if (live) await r.pending; // los bloques ya grabados, guardados
    const blob = await getAudio(s);
    if (!blob.size) throw new Error(ui('sin audio'));
    if (loaded) URL.revokeObjectURL(loaded.url);
    loaded = { id: s.id, url: URL.createObjectURL(blob), stale: false };
    // La grabación en curso sigue creciendo: la próxima vez se vuelve a leer.
    if (live) setTimeout(() => { if (loaded && loaded.id === s.id) loaded.stale = true; }, 5000);
    audio.src = loaded.url;
    audio.playbackRate = Number($('hp-rate').value) || 1;
    await ensureDuration();
    $('hist-player').hidden = false;
    $('hp-title').textContent = s.name;
    buildTimeline();
  }

  // El audio de MediaRecorder no indica su duración: se obtiene saltando al final antes de reproducir.
  async function ensureDuration() {
    if (audio.readyState < 1) {
      await new Promise((res) => { audio.addEventListener('loadedmetadata', res, { once: true }); audio.addEventListener('error', res, { once: true }); setTimeout(res, 3000); });
    }
    if (Number.isFinite(audio.duration)) return;
    await new Promise((resolve) => {
      const done = () => { audio.removeEventListener('durationchange', check); resolve(); };
      const check = () => { if (Number.isFinite(audio.duration)) done(); };
      audio.addEventListener('durationchange', check);
      audio.currentTime = 1e9;
      setTimeout(done, 3000);
    });
    audio.currentTime = 0;
  }

  async function playFrom(line) {
    hideListen();
    let s;
    let offset;
    if (selected === ALL) {
      const t = line.start || line.t;
      s = sessionAt(t);
      if (!s) return;
      offset = audioPos(s, t);
    } else {
      s = session;
      offset = line.offset;
    }
    if (!s) return;
    try { await loadAudio(s); } catch (e) {
      $('hist-tip').textContent = ui('El audio de esta frase todavía no está disponible. Inténtelo de nuevo en unos segundos.');
      return;
    }
    audio.currentTime = Math.max(0, offset - PREROLL);
    audio.play().catch(() => {});
  }

  function buildTimeline() {
    timeline = [];
    if (!loaded) return;
    for (const { row, line } of (selected === ALL ? captions.entries() : rows.values())) {
      let off = null;
      if (selected === ALL) {
        const t = line.start || line.t;
        const s = sessionAt(t);
        if (s && s.id === loaded.id) off = audioPos(s, t);
      } else if (selected === loaded.id) off = line.offset;
      if (off != null) timeline.push({ offset: off, row });
    }
    timeline.sort((a, b) => a.offset - b.offset);
    highlight();
  }

  // Resalta la frase que suena (solo una clase: no altera una selección).
  function highlight() {
    let cur = null;
    if (!audio.paused || audio.currentTime > 0) {
      const t = audio.currentTime + 0.2;
      for (const e of timeline) { if (e.offset <= t) cur = e.row; else break; }
    }
    if (cur === playingRow) return;
    if (playingRow) playingRow.classList.remove('h-playing');
    playingRow = cur;
    if (cur) {
      cur.classList.add('h-playing');
      // Sigue el audio dentro de la lista si la frase quedó fuera de la vista (y no hay selección).
      if (!audio.paused && !hasSelection()) {
        const sc = selected === ALL ? captions.scroller : box;
        const b = sc.getBoundingClientRect();
        const r = cur.getBoundingClientRect();
        if (r.top < b.top || r.bottom > b.bottom) {
          if (selected === ALL) captions.follow = false;
          sc.scrollTop += r.top - b.top - sc.clientHeight / 3;
        }
      }
    }
  }

  const fmt = (s) => (Number.isFinite(s) ? fmtDuration(s) : '0:00');
  function showTime() {
    const d = Number.isFinite(audio.duration) ? audio.duration : 0;
    $('hp-time').textContent = `${fmt(audio.currentTime)} / ${fmt(d)}`;
    const seek = $('hp-seek');
    seek.max = String(d || 1);
    if (!seek.matches(':active')) seek.value = String(audio.currentTime);
  }
  audio.addEventListener('timeupdate', () => { showTime(); highlight(); });
  audio.addEventListener('durationchange', showTime);
  audio.addEventListener('play', () => { $('hp-play').textContent = '❚❚'; $('hp-play').setAttribute('aria-label', ui('Pausa')); });
  audio.addEventListener('pause', () => { $('hp-play').textContent = '▶'; $('hp-play').setAttribute('aria-label', ui('Reproducir')); });
  $('hp-play').addEventListener('click', () => { if (audio.paused) audio.play().catch(() => {}); else audio.pause(); });
  $('hp-seek').addEventListener('input', () => { audio.currentTime = Number($('hp-seek').value); });
  $('hp-back').addEventListener('click', () => { audio.currentTime = Math.max(0, audio.currentTime - 5); });
  $('hp-rate').addEventListener('change', () => { audio.playbackRate = Number($('hp-rate').value) || 1; });
  $('hp-close').addEventListener('click', closePlayer);
  function closePlayer() {
    audio.pause();
    $('hist-player').hidden = true;
    if (playingRow) playingRow.classList.remove('h-playing');
    playingRow = null;
  }

  // Pulsar la hora de una frase: escuchar desde ahí.
  box.addEventListener('click', (e) => {
    const at = e.target.closest('.h-at');
    if (!at || at.disabled) return;
    const r = rows.get(keyOf(at.closest('.h-row')));
    if (r) playFrom(r.line);
  });
  const keyOf = (row) => { const k = row.dataset.key; return /^\d+$/.test(k) ? Number(k) : k; };

  // ---------- «Escuchar desde aquí» junto a la frase seleccionada ----------
  let target = null;
  function hideListen() { listen.hidden = true; target = null; }
  function placeListen() {
    const sel = document.getSelection();
    if (!sel || !sel.rangeCount || !isVisible()) { hideListen(); return; }
    const range = sel.getRangeAt(0);
    const inCaps = selected === ALL && capRoot.contains(range.startContainer);
    if (!inCaps && !box.contains(range.startContainer)) { hideListen(); return; }
    const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    if (inCaps) {
      const row = node && node.closest('.cap-line');
      if (!row || !row.classList.contains('cap-audio') || !row.__line) { hideListen(); return; }
      target = row.__line;
    } else {
      const row = node && node.closest('.h-row');
      if (!row || !row.classList.contains('h-audio')) { hideListen(); return; }
      const r = rows.get(keyOf(row));
      if (!r) { hideListen(); return; }
      target = r.line;
    }
    const row = node.closest('.cap-line, .h-row');
    const rects = range.getClientRects();
    const first = rects.length ? rects[0] : row.getBoundingClientRect();
    const last = rects.length ? rects[rects.length - 1] : first;
    const m = main.getBoundingClientRect();
    listen.hidden = false;
    const w = listen.offsetWidth;
    let x = (sel.isCollapsed ? first.left : last.right) - m.left - w / 2;
    x = Math.max(8, Math.min(x, m.width - w - 8));
    let y = last.bottom - m.top + 6;
    if (y + listen.offsetHeight > m.height - 8) y = first.top - m.top - listen.offsetHeight - 6;
    listen.style.left = `${x}px`;
    listen.style.top = `${y}px`;
  }
  let rafSel = 0;
  document.addEventListener('selectionchange', () => {
    cancelAnimationFrame(rafSel);
    rafSel = requestAnimationFrame(placeListen);
  });
  box.addEventListener('scroll', () => {
    if (!listen.hidden) placeListen();
  });
  // Que el clic en el botón no cambie la selección.
  listen.addEventListener('pointerdown', (e) => e.preventDefault());
  listen.addEventListener('mousedown', (e) => e.preventDefault());
  listen.addEventListener('click', () => { if (target) playFrom(target); });

  // ---------- Acciones ----------
  $('hist-name').addEventListener('change', async () => {
    if (!session) return;
    session.name = $('hist-name').value.trim() || session.name;
    $('hist-name').value = session.name;
    // La grabación en curso guarda su sesión cada pocos segundos: el nombre nuevo debe ir también en su copia.
    const r = active();
    if (r && r.id === session.id) r.session.name = session.name;
    await saveSession(session);
    if ($('hp-title')) $('hp-title').textContent = session.name;
    refresh();
  });
  const fileBase = () => (session ? session.name.replace(/[\\/:*?"<>|]+/g, '-').trim() : 'subtitulos');
  $('hist-dl-txt').addEventListener('click', () => {
    if (selected === ALL) download('subtitulos.txt', transcript.asText(!!(settings && settings.translate)));
    else if (session) download(`${fileBase()}.txt`, `${session.name}\n\n${sessionText({ lines: linesOf() }, { text: isText(session), withTr: !!settings.translate })}\n`);
  });
  // Copiar todo el texto de lo que se ve («Todo el texto» o la grabación elegida): solo las frases, una por línea,
  // sin etiquetas de idioma ni horas, como «Descargar texto» en «Todo el texto».
  const copyBtn = $('hist-copy');
  const copyLbl = copyBtn.querySelector('.lbl') || copyBtn;
  let copyTimer = 0;
  const copyMsg = (msg, ms = 2500) => {
    copyLbl.textContent = msg;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { copyLbl.textContent = ui('Copiar texto'); }, ms);
  };
  copyBtn.addEventListener('click', async () => {
    // Con la traducción activada, cada frase va seguida de su traducción.
    const withTr = !!(settings && settings.translate);
    const lines = linesOf().map((l) => [(l.text || '').trim(), withTr && l.tr ? l.tr : ''].filter(Boolean).join('\n')).filter(Boolean);
    if (!lines.length) { copyMsg(ui('No hay texto que copiar')); return; }
    if (await copyText(lines.join('\n'))) {
      copyMsg(ui`Copiado ✓ (${lines.length} ${lines.length === 1 ? ui('frase') : ui('frases')})`);
      return;
    }
    // Sin acceso al portapapeles: se selecciona el texto en pantalla para copiarlo a mano.
    const view = selected === ALL ? capRoot : box;
    const range = document.createRange();
    range.selectNodeContents(view);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    copyMsg(matchMedia('(pointer: coarse)').matches ? ui('Texto seleccionado: pulse Copiar') : ui('Pulse Ctrl+C para copiar'), 5000);
  });
  $('hist-dl-audio').addEventListener('click', async () => session && download(`${fileBase()}.${extOf(session.mime)}`, await getAudio(session)));

  // Aviso breve en el botón; al salir de la espera (o al pulsar otra vez) recupera su texto.
  let delTimer = 0;
  const delNote = (text) => {
    clearTimeout(delTimer);
    delText.textContent = text;
    delTimer = setTimeout(() => { del.dataset.confirm = 'false'; delText.textContent = delLabel(); }, 4000);
  };
  del.addEventListener('click', async () => {
    if (del.dataset.confirm !== 'true') {
      del.dataset.confirm = 'true';
      delNote(ui('Pulse de nuevo para confirmar'));
      return;
    }
    clearTimeout(delTimer);
    del.dataset.confirm = 'false';
    delText.textContent = delLabel();
    // El registro anterior puede estar esperando una última frase: si se borra, que no vuelva a guardarse con ella.
    const o = older();
    if (o && (selected === ALL ? o.text : session && o.id === session.id)) o.discard();
    if (selected === ALL) {
      // Borra el texto y los registros de solo texto. Los que tienen audio se borran uno a uno.
      const r = active();
      if (r && r.text) { if (isRecording()) await r.clear(); else r.discard(); }
      transcript.clear();
      await deleteTextSessions();
      await refresh(); showCount();
      return;
    }
    if (!session) return;
    const r = active();
    if (r && r.id === session.id) {
      if (isRecording()) {
        delNote(ui('Detenga el registro antes de borrarlo'));
        return;
      }
      // Recién detenida: deja de recibir frases para que no vuelva a guardarse después de borrarla.
      r.discard();
    }
    if (loaded && loaded.id === session.id) { closePlayer(); URL.revokeObjectURL(loaded.url); loaded = null; audio.removeAttribute('src'); }
    await deleteSession(session.id);
    session = null;
    selected = ALL;
    await refresh();
    select(ALL);
  });

  $('hist-all').addEventListener('click', () => select(ALL));

  // Al mostrar la vista.
  async function show() {
    await refresh();
    if (selected === ALL) renderHead(); else await select(selected);
  }
  function hide() { hideListen(); }

  $('hist-count').textContent = transcript.lines.length ? String(transcript.lines.length) : '';
  // La vista de subtítulos pregunta por cada frase si hay audio y avisa cuando se pulsa ▶.
  captions.enableHistory({
    hasAudio: (line) => !!sessionAt(line.start || line.t),
    onPlay: (line) => { if (selected === ALL) playFrom(line); },
  });
  refresh();
  renderHead();

  return { refresh, show, hide, select, showAll: () => { if (selected !== ALL || picked) select(ALL); } };
}
