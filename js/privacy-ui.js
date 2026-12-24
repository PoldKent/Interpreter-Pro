// Ajustes → «Privacidad y datos»: espacio ocupado y «Borrar todos los datos».
// La sección y el diálogo de confirmación se buscan por id, de modo que pueden estar en cualquier parte de la página.

import { ui } from './i18n.js';
import { appUsage, wipeAppData } from './data-reset.js';
import { fmtBytes } from './sessions.js';

// Parámetro de la dirección que indica que se acaban de borrar los datos (ver index.html). No se usa sessionStorage:
// Chrome puede devolver una copia antigua al recargar la página fuera del aislamiento de origen.
const WIPED_PARAM = 'datos-borrados';

// app: { isRunning(), beforeWipe(), showNote(text) }
export function initPrivacyUI(app) {
  const $ = (id) => document.getElementById(id);
  if (!$('privacy-section')) return { refresh() {} };

  // ---------- Espacio ocupado ----------
  let usage = null;
  async function refresh() {
    try { usage = await appUsage(); } catch (e) { usage = null; }
    const el = $('storage-usage');
    if (!usage) { el.textContent = ui('No se pudo calcular el espacio ocupado.'); return; }
    if (usage.total < 64 * 1024) { el.textContent = ui('La aplicación todavía no guardó modelos ni registros en este navegador.'); return; }
    const parts = [];
    if (usage.models) parts.push(ui`modelos de reconocimiento, ${fmtBytes(usage.models)}`);
    if (usage.recordingCount) parts.push(`${usage.recordingCount === 1 ? ui('1 registro') : ui`${usage.recordingCount} registros`}, ${fmtBytes(usage.recordings)}`);
    if (usage.other) parts.push(ui`historial y ajustes, ${fmtBytes(usage.other)}`);
    el.textContent = ui`La aplicación ocupa ${fmtBytes(usage.total)} en este navegador (${parts.join('; ')}).`;
  }

  // ---------- Borrar todos los datos ----------
  const dlg = $('wipe-dlg');
  const confirmBtn = $('wipe-confirm');
  let wiping = false;
  function openWipe() {
    const running = app.isRunning();
    $('wipe-running').hidden = !running;
    confirmBtn.disabled = running;
    confirmBtn.textContent = ui('Borrar todo');
    $('wipe-progress').textContent = '';
    showSizes();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    $('wipe-cancel').focus();
  }
  function showSizes() {
    $('wipe-models-size').textContent = usage && usage.models ? ` (${fmtBytes(usage.models)})` : '';
    $('wipe-rec-count').textContent = usage && usage.recordingCount ? ` (${usage.recordingCount === 1 ? ui('1 registro') : ui`${usage.recordingCount} registros`})` : '';
  }
  $('wipe-all').addEventListener('click', () => { openWipe(); refresh().then(() => { if (dlg.open) showSizes(); }); });
  dlg.addEventListener('cancel', (e) => { if (wiping) e.preventDefault(); });
  dlg.addEventListener('close', () => { if (wiping) dlg.showModal(); });
  confirmBtn.addEventListener('click', async () => {
    if (confirmBtn.dataset.reload === 'true') { location.reload(); return; }
    if (app.isRunning()) { $('wipe-running').hidden = false; return; }
    wiping = true;
    confirmBtn.disabled = true;
    $('wipe-cancel').disabled = true;
    try { app.beforeWipe(); } catch (e) { console.warn(e); }
    const res = await wipeAppData((step) => { $('wipe-progress').textContent = step; });
    wiping = false;
    if (res.ok) {
      $('wipe-progress').textContent = ui('Listo. Se borraron todos los datos. La página se recargará…');
      const next = new URL(location.href);
      next.searchParams.set(WIPED_PARAM, '1');
      setTimeout(() => location.replace(next.href), 600);
      return;
    }
    $('wipe-progress').textContent = ui`No se pudo borrar todo: ${res.problems.join('; ')}. El resto ya se borró.`;
    confirmBtn.textContent = ui('Recargar la página');
    confirmBtn.dataset.reload = 'true';
    confirmBtn.disabled = false;
    $('wipe-cancel').disabled = false;
  });

  // Aviso después de borrar. La página puede recargarse una vez más al volver a instalar su service worker
  // (ver index.html): el aviso se muestra en la carga definitiva.
  const here = new URL(location.href);
  if (here.searchParams.has(WIPED_PARAM)) {
    const show = () => {
      here.searchParams.delete(WIPED_PARAM);
      try { history.replaceState(history.state, '', here.href); } catch (e) { /* */ }
      app.showNote(ui('Se borraron de este navegador todos los datos de Interpreter Pro: modelos, historial, registros y ajustes.'));
    };
    // Si la página va a recargarse para el aislamiento de origen (ver index.html), el aviso se muestra en esa carga;
    // si por algún motivo no se recarga, se muestra igualmente unos segundos después.
    if (!window.ipCoiReloadPending) show();
    else navigator.serviceWorker.ready.then(() => setTimeout(show, 4000), show);
  }

  refresh();
  return { refresh };
}
