// Ajustes → «Privacidad y datos»: información técnica opcional para el desarrollo y «Borrar todos los datos».
// La sección y el diálogo de confirmación se buscan por id, de modo que pueden estar en cualquier parte de la página.

import { ui, LOCALE } from './i18n.js';
import { diag, canSend } from './diagnostics.js';
import { appUsage, wipeAppData } from './data-reset.js';
import { fmtBytes } from './sessions.js';

// Parámetro de la dirección que indica que se acaban de borrar los datos (ver index.html). No se usa sessionStorage:
// Chrome puede devolver una copia antigua al recargar la página fuera del aislamiento de origen.
const WIPED_PARAM = 'datos-borrados';

// app: { download(name, data), isRunning(), beforeWipe(), showNote(text) }
export function initPrivacyUI(app) {
  const $ = (id) => document.getElementById(id);
  const optin = $('diag-optin');
  if (!optin) return { refresh() {} };

  // ---------- Información técnica ----------
  const model = $('diag-model');
  const json = $('diag-json');
  const details = $('diag-details');
  if (!canSend()) {
    // Sin destino configurado, el informe solo puede copiarse o descargarse.
    $('diag-optin-text').textContent = ui('Registrar información técnica para enviarla al desarrollador');
    $('diag-hint').textContent = ui('Opcional y desactivado de forma predeterminada. Al detener los subtítulos se prepara un informe anónimo con el tipo de equipo, el navegador, el modelo de reconocimiento y los tiempos de carga y de respuesta, que puede copiar o descargar para enviarlo. Nunca incluye audio, texto transcrito, nombres de dispositivos ni datos personales.');
  }
  function showDiag() {
    optin.checked = diag.on;
    $('diag-model-row').hidden = !diag.on;
    if (document.activeElement !== model) model.value = diag.model;
    const st = $('diag-status');
    const pending = diag.pending();
    let text = '';
    if (diag.on && canSend()) {
      text = diag.sent
        ? ui`Gracias. Informes enviados desde este navegador: ${diag.sent} (el último, ${new Date(diag.lastSent).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' })}).`
        : ui('Gracias. El primer informe se enviará al detener los subtítulos.');
      if (pending) text += ui` ${pending === 1 ? ui('Hay 1 informe pendiente') : ui`Hay ${pending} informes pendientes`}: se enviará cuando haya conexión.`;
    } else if (diag.on) text = ui('El informe se actualiza al detener los subtítulos. Cópielo o descárguelo para enviarlo.');
    st.textContent = text;
    st.hidden = !text;
    if (details.open) renderReport();
  }
  async function renderReport() {
    const r = await diag.preview();
    json.textContent = JSON.stringify(r, null, 2);
  }
  optin.addEventListener('change', () => { diag.setOn(optin.checked); showDiag(); });
  model.addEventListener('input', () => diag.setModel(model.value));
  model.addEventListener('change', () => { diag.setModel(model.value); if (details.open) renderReport(); });
  details.addEventListener('toggle', () => { if (details.open) renderReport(); });
  $('diag-copy').addEventListener('click', async () => {
    const r = await diag.preview();
    const text = JSON.stringify(r, null, 2);
    const btn = $('diag-copy');
    try { await navigator.clipboard.writeText(text); btn.textContent = ui('Copiado'); } catch (e) {
      // Sin acceso al portapapeles: se selecciona el texto para copiarlo con Ctrl+C.
      const range = document.createRange(); range.selectNodeContents(json);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      btn.textContent = ui('Pulse Ctrl+C para copiar');
    }
    setTimeout(() => { btn.textContent = ui('Copiar'); }, 2500);
  });
  $('diag-download').addEventListener('click', async () => {
    const r = await diag.preview();
    app.download(`interpreter-pro-informe-${r.fecha || 'equipo'}.json`, new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' }));
  });
  diag.subscribe(showDiag);
  showDiag();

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
