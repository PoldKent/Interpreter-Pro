// Lista de grabaciones (Historial → Grabaciones) y vista de una grabación con su audio y su texto.

import { listSessions, getSession, getAudio, saveSession, deleteSession, storageInfo, fmtDuration, fmtBytes, sessionText, extOf } from './sessions.js';

// active(): grabación en curso, o la última si aún recibe la frase final tras Detener (ver Recording.accepting).
export function initRecordingsUI({ $, download, openDialog, isRecording, active = () => null, settings }) {
  let current = null;
  let audioUrl = '';

  async function refresh() {
    const section = $('rec-section');
    let sessions = [];
    try { sessions = await listSessions(); } catch (e) { console.warn('Sin acceso a las grabaciones:', e); }
    section.hidden = settings.historyMode !== 'manual' && !sessions.length;
    const list = $('rec-list');
    list.replaceChildren();
    if (!sessions.length) {
      const li = document.createElement('li');
      li.className = 'rec-empty';
      li.textContent = 'Todavía no hay grabaciones. En el modo Manual, pulse «Grabar» para crear una.';
      list.append(li);
    }
    for (const s of sessions) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ghost';
      const name = document.createElement('span');
      name.textContent = s.name;
      const when = document.createElement('span');
      when.className = 'rec-when';
      const live = isRecording() && !s.stopped && Date.now() - s.end < 30000;
      when.textContent = `${live ? '● ' : ''}${fmtDuration((s.end - s.start) / 1000)} · ${s.lines.length} frases${s.hasAudio ? ` · ${fmtBytes(s.bytes)}` : ''}`;
      b.append(name, when);
      b.addEventListener('click', () => openSession(s.id));
      li.append(b);
      list.append(li);
    }
    const info = await storageInfo();
    $('rec-storage').textContent = info.quota
      ? `Espacio usado en este equipo: ${fmtBytes(info.usage)} de ${fmtBytes(info.quota)} disponibles.${info.persisted ? '' : ' El navegador podría borrar los datos si el disco se llena; exporte las grabaciones importantes.'}`
      : '';
  }

  async function openSession(id) {
    const s = await getSession(id);
    if (!s) { refresh(); return; }
    current = s;
    $('rec-name').value = s.name;
    const d = new Date(s.start);
    $('rec-meta').textContent = `${d.toLocaleString('es', { dateStyle: 'long', timeStyle: 'short' })} · ${fmtDuration((s.end - s.start) / 1000)}${s.hasAudio ? ` · ${fmtBytes(s.bytes)}` : ' · sin audio'}${s.stereo ? ' · micrófono a la izquierda y sistema a la derecha' : ''}`;
    const audio = $('rec-audio');
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = '';
    audio.hidden = !s.hasAudio;
    $('rec-dl-audio').hidden = !s.hasAudio;
    if (s.hasAudio) {
      audioUrl = URL.createObjectURL(await getAudio(s));
      audio.src = audioUrl;
    } else audio.removeAttribute('src');
    renderLines(s);
    openDialog('rec-dlg');
  }

  function renderLines(s) {
    const box = $('rec-lines');
    box.replaceChildren();
    if (!s.lines.length) {
      const p = document.createElement('p');
      p.className = 'rec-empty';
      p.textContent = 'Esta grabación no contiene texto.';
      box.append(p);
    }
    for (const l of s.lines) {
      const p = document.createElement('p');
      p.className = 'rec-line';
      const at = document.createElement('button');
      at.type = 'button';
      at.className = 'rec-at';
      at.textContent = fmtDuration(l.offset);
      at.title = 'Escuchar desde aquí';
      at.addEventListener('click', () => seek(l.offset));
      const lang = document.createElement('span');
      lang.className = 'rec-lang';
      lang.textContent = (l.lang || '').toUpperCase();
      const text = document.createElement('span');
      text.textContent = l.text;
      p.append(at, lang, text);
      box.append(p);
    }
  }

  // El audio de MediaRecorder no indica su duración; se obtiene antes de saltar a un punto.
  async function seek(offset) {
    const audio = $('rec-audio');
    if (!audio.src) return;
    if (!Number.isFinite(audio.duration)) {
      await new Promise((resolve) => {
        const done = () => { audio.removeEventListener('durationchange', check); resolve(); };
        const check = () => { if (Number.isFinite(audio.duration)) done(); };
        audio.addEventListener('durationchange', check);
        audio.currentTime = 1e9;
        setTimeout(done, 3000);
      });
    }
    audio.currentTime = Math.max(0, offset - 1);
    audio.play().catch(() => {});
  }

  $('rec-name').addEventListener('change', async () => {
    if (!current) return;
    current.name = $('rec-name').value.trim() || current.name;
    $('rec-name').value = current.name;
    // La grabación en curso guarda su sesión cada pocos segundos: el nombre nuevo debe ir también en su copia.
    const r = active();
    if (r && r.id === current.id) r.session.name = current.name;
    await saveSession(current);
    refresh();
  });
  const fileBase = () => (current ? current.name.replace(/[\\/:*?"<>|]+/g, '-').trim() : 'grabacion');
  $('rec-dl-txt').addEventListener('click', () => current && download(`${fileBase()}.txt`, `${current.name}\n\n${sessionText(current)}\n`));
  $('rec-dl-audio').addEventListener('click', async () => current && download(`${fileBase()}.${extOf(current.mime)}`, await getAudio(current)));
  $('rec-delete').addEventListener('click', async () => {
    const b = $('rec-delete');
    if (b.dataset.confirm !== 'true') {
      b.dataset.confirm = 'true';
      b.textContent = 'Pulse de nuevo para confirmar';
      setTimeout(() => { b.dataset.confirm = 'false'; b.textContent = 'Borrar grabación'; }, 4000);
      return;
    }
    b.dataset.confirm = 'false';
    b.textContent = 'Borrar grabación';
    if (!current) return;
    const r = active();
    if (r && r.id === current.id) {
      if (isRecording()) {
        b.textContent = 'Detenga la grabación antes de borrarla';
        setTimeout(() => { b.textContent = 'Borrar grabación'; }, 4000);
        return;
      }
      // Recién detenida: deja de recibir frases para que no vuelva a guardarse después de borrarla.
      r.discard();
    }
    await deleteSession(current.id);
    current = null;
    const d = $('rec-dlg');
    if (d.close) d.close(); else d.removeAttribute('open');
    refresh();
  });
  $('rec-dlg').addEventListener('close', () => { $('rec-audio').pause(); });

  return { refresh };
}
