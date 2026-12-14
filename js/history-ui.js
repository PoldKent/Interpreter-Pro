// Historial: una de las herramientas principales, en una pestaña junto a los subtítulos.
// A la izquierda, «Todo el texto» (el historial continuo) y cada grabación del modo Manual. A la derecha, el texto
// de lo elegido, que se selecciona y se copia como cualquier otro texto. Si la frase tiene audio grabado, al
// seleccionarla (o al pulsar su hora) se puede escuchar desde ese punto, y la frase que suena queda resaltada.
//
// Cada frase reserva un hueco (.h-tr) para la traducción, que se añadirá aquí mismo en una próxima versión.

import { listSessions, getSession, getAudio, saveSession, deleteSession, storageInfo, fmtDuration, fmtBytes, sessionText, extOf } from './sessions.js';

const ALL = 'all';
const PREROLL = 0.8; // segundos de audio antes del comienzo calculado de la frase, para no cortar la primera palabra
const fold = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const hhmm = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
function dayLabel(t) {
  const d = new Date(t);
  const today = new Date();
  const y = new Date(today.getTime() - 86400000);
  if (dayKey(d) === dayKey(today)) return 'Hoy';
  if (dayKey(d) === dayKey(y)) return 'Ayer';
  const s = d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// transcript: historial continuo. active(): grabación en curso, o la última si aún recibe la frase final tras Detener.
export function initHistoryUI({ $, transcript, download, isRecording, active = () => null, settings, isVisible, openSettings }) {
  const box = $('hist-lines');
  const main = box.closest('.hist-main');
  const audio = $('hp-audio');
  const listen = $('hist-listen');

  let selected = ALL; // ALL o el id de una grabación
  let session = null; // grabación elegida (objeto guardado)
  let sessions = [];
  let dirty = true; // el texto de «Todo el texto» cambió mientras no se veía
  let lastDay = '';
  const rows = new Map(); // id de frase -> { row, line }
  const deferred = new Map(); // cambios esperando a que se suelte la selección (null = quitar la frase)
  let loaded = null; // { id, url, stale } audio cargado en el reproductor
  let timeline = []; // [{ offset, row }] de la grabación cargada, para resaltar la frase que suena
  let playingRow = null;
  let follow = true;

  // ---------- Lista de la izquierda ----------
  async function refresh() {
    try { sessions = await listSessions(); } catch (e) { console.warn('Sin acceso a las grabaciones:', e); sessions = []; }
    if (selected !== ALL && !sessions.some((s) => s.id === selected)) { selected = ALL; session = null; }
    renderList();
    if (selected === ALL) markAudioRows();
    showTip();
    const info = await storageInfo();
    $('hist-storage').textContent = info.quota && sessions.length
      ? `Grabaciones: ${fmtBytes(sessions.reduce((n, s) => n + (s.bytes || 0), 0))}. Espacio disponible en este equipo: ${fmtBytes(Math.max(0, info.quota - info.usage))}.${info.persisted ? '' : ' Si el disco se llena, el navegador podría borrar los datos: descargue las grabaciones importantes.'}`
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
    t.textContent = title;
    if (opts.live) { const dot = document.createElement('span'); dot.className = 'hi-live'; dot.textContent = 'Grabando'; t.append(dot); }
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
    list.append(item(ALL, 'Todo el texto', n ? `${n} ${n === 1 ? 'frase' : 'frases'}` : 'Sin texto todavía'));
    if (sessions.length) {
      const h = document.createElement('li');
      h.className = 'hist-group';
      h.textContent = 'Grabaciones';
      list.append(h);
    }
    const r = active();
    for (const s of sessions) {
      const live = isRecording() && r && r.id === s.id;
      const d = new Date(s.start);
      const when = d.toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      list.append(item(s.id, s.name, `${when} · ${fmtDuration((s.end - s.start) / 1000)}${s.hasAudio ? '' : ' · sin audio'}`, { live }));
    }
  }

  async function select(id) {
    if (id !== ALL) {
      const s = await getSession(id);
      if (!s) { refresh(); return; }
      session = s;
    } else session = null;
    selected = id;
    for (const b of $('hist-list').querySelectorAll('.hist-item')) b.setAttribute('aria-current', String(b.dataset.id === id));
    renderHead();
    renderLines();
    follow = true;
    toBottom();
  }

  // ---------- Cabecera: nombre, datos y acciones ----------
  function renderHead() {
    const rec = selected !== ALL && session;
    $('hist-heading').hidden = !!rec;
    $('hist-name').hidden = !rec;
    $('hist-dl-audio').hidden = !(rec && session.hasAudio);
    $('hist-delete').textContent = rec ? 'Borrar grabación' : 'Borrar historial';
    if (rec) {
      $('hist-name').value = session.name;
      const d = new Date(session.start);
      $('hist-meta').textContent = `${d.toLocaleString('es', { dateStyle: 'long', timeStyle: 'short' })} · ${fmtDuration((session.end - session.start) / 1000)}${session.hasAudio ? ` · ${fmtBytes(session.bytes)}` : ' · sin audio'}${session.stereo ? ' · micrófono a la izquierda y sonido del equipo a la derecha' : ''}`;
    } else {
      const n = transcript.lines.length;
      $('hist-meta').textContent = n ? `${n} ${n === 1 ? 'frase' : 'frases'} guardadas en este equipo` : '';
    }
    showTip();
  }

  function showTip() {
    const tip = $('hist-tip');
    const anyAudio = sessions.some((s) => s.hasAudio);
    tip.replaceChildren();
    if (selected !== ALL && session && session.hasAudio) {
      tip.textContent = 'Seleccione una frase, o pulse su hora, para escuchar el audio desde ese punto.';
    } else if (selected === ALL && anyAudio) {
      tip.textContent = 'Las frases con ▶ tienen audio grabado: selecciónelas, o pulse su hora, para escucharlas.';
    } else if (settings.historyMode !== 'manual') {
      tip.append('Para poder escuchar el audio de cada frase, active la grabación en ');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'inline-link';
      b.textContent = 'Ajustes → Historial y grabaciones';
      b.addEventListener('click', () => openSettings && openSettings());
      tip.append(b, ' («Manual con grabación»).');
    } else if (selected === ALL) {
      tip.textContent = 'Pulse «Grabar» para crear una grabación: cada frase quedará enlazada con su audio.';
    } else tip.textContent = 'Esta grabación no contiene audio.';
  }

  // ---------- Frases ----------
  function linesOf() {
    if (selected === ALL) return transcript.lines;
    const r = active();
    if (r && r.id === selected && r.lines) return [...r.lines.values()].sort((a, b) => a.offset - b.offset);
    return session ? session.lines : [];
  }

  // Grabación con audio que contiene el momento t (milisegundos), para las frases de «Todo el texto».
  function sessionAt(t) {
    const r = active();
    for (const s of sessions) {
      if (!s.hasAudio && !(r && r.id === s.id)) continue;
      const end = r && r.id === s.id ? Infinity : s.end + 2000;
      if (t >= s.start - 1000 && t <= end) return s;
    }
    return null;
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
    // Hueco para la traducción (próxima versión).
    const tr = document.createElement('span');
    tr.className = 'h-tr';
    tr.hidden = true;
    row.append(meta, txt, tr);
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
      has = !!(session && session.hasAudio) || !!(active() && active().id === selected && isRecording());
      at.textContent = fmtDuration(line.offset);
    }
    row.classList.toggle('h-audio', has);
    at.disabled = !has;
    at.title = has ? 'Escuchar desde aquí' : '';
  }

  function markAudioRows() { for (const { row, line } of rows.values()) setRowAudio(row, line); }

  function dayHeader(t) {
    const h = document.createElement('div');
    h.className = 'h-day';
    h.textContent = dayLabel(t);
    return h;
  }

  function renderLines() {
    rows.clear();
    deferred.clear();
    hideListen();
    lastDay = '';
    const frag = document.createDocumentFragment();
    const lines = linesOf();
    for (const [i, l] of lines.entries()) {
      if (selected === ALL) {
        const k = dayKey(l.t);
        if (k !== lastDay) { frag.append(dayHeader(l.t)); lastDay = k; }
      }
      frag.append(rowNode(l, i));
    }
    box.replaceChildren(frag);
    if (!lines.length) {
      const p = document.createElement('p');
      p.className = 'h-empty';
      p.textContent = selected === ALL
        ? `Todavía no hay texto. Pulse ${settings.historyMode === 'manual' ? 'Grabar' : 'Empezar'} y lo que se transcriba quedará guardado aquí.`
        : 'Esta grabación no contiene texto.';
      box.append(p);
    }
    if (selected === ALL) dirty = false;
    applySearch();
    buildTimeline();
    renderHead();
  }

  // ---------- Cambios en vivo de «Todo el texto» ----------
  const selectionIn = (node) => {
    const sel = document.getSelection();
    return !!(sel && !sel.isCollapsed && sel.rangeCount && sel.getRangeAt(0).intersectsNode(node));
  };
  const hasSelection = () => {
    const sel = document.getSelection();
    return !!(sel && !sel.isCollapsed && sel.rangeCount && box.contains(sel.getRangeAt(0).commonAncestorContainer));
  };
  const nearBottom = () => box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  function toBottom() { box.scrollTop = box.scrollHeight; }

  function updateRow(line) {
    const r = rows.get(line.id);
    if (!r) return;
    r.row.dataset.lang = line.lang || '';
    r.row.classList.toggle('h-pending', !!line.pending);
    r.row.querySelector('.h-tag').textContent = (line.lang || '').toUpperCase();
    r.row.querySelector('.h-text').textContent = line.text;
    setRowAudio(r.row, line);
  }
  function removeRow(id) {
    const r = rows.get(id);
    if (r) r.row.remove();
    rows.delete(id);
  }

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
    if (selected !== ALL || !isVisible()) { dirty = true; return; }
    if (dirty || ev.type === 'reset') { renderLines(); toBottom(); renderList(); return; }
    const stick = follow && nearBottom();
    if (ev.type === 'update' || ev.type === 'remove') {
      const row = rows.get(ev.line.id);
      if (!row) return;
      if (selectionIn(row.row)) { deferred.set(ev.line.id, ev.type === 'update' ? ev.line : null); return; }
      if (ev.type === 'remove') removeRow(ev.line.id); else updateRow(ev.line);
    } else if (ev.type === 'insert') {
      const prev = rows.get(ev.after);
      const node = rowNode(ev.line);
      if (prev && prev.row.isConnected) prev.row.after(node); else box.append(node);
      filterRow(node);
    } else if (ev.type === 'add') {
      if (ev.dropped) { renderLines(); toBottom(); return; }
      const empty = box.querySelector('.h-empty');
      if (empty) empty.remove();
      const k = dayKey(ev.line.t);
      if (k !== lastDay) { box.append(dayHeader(ev.line.t)); lastDay = k; }
      const node = rowNode(ev.line);
      box.append(node);
      filterRow(node);
    }
    const first = $('hist-list').querySelector('.hist-item .hi-sub');
    if (first) { const n = transcript.lines.length; first.textContent = n ? `${n} ${n === 1 ? 'frase' : 'frases'}` : 'Sin texto todavía'; }
    if (stick && !hasSelection()) toBottom();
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
    let header = null;
    let headerHas = false;
    for (const el of box.children) {
      if (el.classList.contains('h-day')) {
        if (header) header.hidden = !headerHas;
        header = el; headerHas = false;
      } else if (el.classList.contains('h-row')) {
        filterRow(el);
        if (!el.hidden) { shown++; headerHas = true; }
      }
    }
    if (header) header.hidden = !headerHas;
    const out = $('hist-found');
    out.hidden = !query;
    out.textContent = query ? (shown ? `${shown} ${shown === 1 ? 'frase encontrada' : 'frases encontradas'}` : 'No se encontró ninguna frase.') : '';
  }
  $('hist-search').addEventListener('input', () => { applySearch(); hideListen(); });

  // ---------- Audio ----------
  async function loadAudio(s) {
    const r = active();
    const live = r && r.id === s.id;
    if (loaded && loaded.id === s.id && !(live && loaded.stale)) return;
    if (live) await r.pending; // los bloques ya grabados, guardados
    const blob = await getAudio(s);
    if (!blob.size) throw new Error('sin audio');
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
      offset = (t - s.start) / 1000;
    } else {
      s = session;
      offset = line.offset;
    }
    if (!s) return;
    try { await loadAudio(s); } catch (e) {
      $('hist-tip').textContent = 'El audio de esta frase todavía no está disponible. Inténtelo de nuevo en unos segundos.';
      return;
    }
    audio.currentTime = Math.max(0, offset - PREROLL);
    audio.play().catch(() => {});
  }

  function buildTimeline() {
    timeline = [];
    if (!loaded) return;
    for (const { row, line } of rows.values()) {
      let off = null;
      if (selected === ALL) {
        const t = line.start || line.t;
        const s = sessionAt(t);
        if (s && s.id === loaded.id) off = (t - s.start) / 1000;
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
        const b = box.getBoundingClientRect();
        const r = cur.getBoundingClientRect();
        if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - box.clientHeight / 3;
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
  audio.addEventListener('play', () => { $('hp-play').textContent = '❚❚'; $('hp-play').setAttribute('aria-label', 'Pausa'); });
  audio.addEventListener('pause', () => { $('hp-play').textContent = '▶'; $('hp-play').setAttribute('aria-label', 'Reproducir'); });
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
    if (!box.contains(range.startContainer)) { hideListen(); return; }
    const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const row = node && node.closest('.h-row');
    if (!row || !row.classList.contains('h-audio')) { hideListen(); return; }
    const r = rows.get(keyOf(row));
    if (!r) { hideListen(); return; }
    target = r.line;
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
    if (!hasSelection() && deferred.size) {
      for (const [id, l] of deferred) { if (l) updateRow(l); else removeRow(id); }
      deferred.clear();
    }
    cancelAnimationFrame(rafSel);
    rafSel = requestAnimationFrame(placeListen);
  });
  box.addEventListener('scroll', () => {
    follow = nearBottom();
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
    if (selected === ALL) download('subtitulos.txt', transcript.asText());
    else if (session) download(`${fileBase()}.txt`, `${session.name}\n\n${sessionText({ lines: linesOf() })}\n`);
  });
  $('hist-dl-audio').addEventListener('click', async () => session && download(`${fileBase()}.${extOf(session.mime)}`, await getAudio(session)));

  const del = $('hist-delete');
  const delLabel = () => (selected === ALL ? 'Borrar historial' : 'Borrar grabación');
  del.addEventListener('click', async () => {
    if (del.dataset.confirm !== 'true') {
      del.dataset.confirm = 'true';
      del.textContent = 'Pulse de nuevo para confirmar';
      setTimeout(() => { del.dataset.confirm = 'false'; del.textContent = delLabel(); }, 4000);
      return;
    }
    del.dataset.confirm = 'false';
    del.textContent = delLabel();
    if (selected === ALL) { transcript.clear(); renderLines(); renderList(); return; }
    if (!session) return;
    const r = active();
    if (r && r.id === session.id) {
      if (isRecording()) {
        del.textContent = 'Detenga la grabación antes de borrarla';
        setTimeout(() => { del.textContent = delLabel(); }, 4000);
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

  // Al mostrar la pestaña.
  async function show() {
    await refresh();
    if (selected === ALL) { if (dirty) renderLines(); else renderHead(); toBottom(); } else await select(selected);
  }
  function hide() { hideListen(); }

  $('hist-count').textContent = transcript.lines.length ? String(transcript.lines.length) : '';
  return { refresh, show, hide, select };
}
