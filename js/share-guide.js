// Guía para compartir el sonido del equipo con «compartir pantalla», para quien no tiene un cable virtual.
// Lo que hay que elegir en el selector depende del navegador, del sistema y del idioma del navegador:
// - Windows y ChromeOS (Chrome, Edge, Opera, Brave): «Toda la pantalla» + «Compartir también el audio del sistema».
//   Ese interruptor viene desactivado: es el paso que más se olvida.
// - macOS: lo mismo con macOS 14.2 o posterior y Chrome 142 o posterior; antes, solo el sonido de una pestaña.
// - Linux: solo el sonido de una pestaña.
// - Firefox y Safari: no comparten sonido.

import { ui } from './i18n.js';
const UA = navigator.userAgent;
const CHROMIUM = /Chrome\/|Chromium\//.test(UA) && !/Firefox\//.test(UA);
const EDGE = /Edg\//.test(UA);
const MAC = /Macintosh|Mac OS X/.test(UA);
const WIN_OR_CROS = /Windows|CrOS/.test(UA);
// Los nombres del selector aparecen en el idioma del navegador.
const EN_UI = /^en\b/i.test(navigator.language || '');

export function shareKind() {
  const md = navigator.mediaDevices;
  if (!md || !md.getDisplayMedia || !CHROMIUM) return 'none';
  if (WIN_OR_CROS) return 'system';
  if (MAC) return 'mac';
  return 'tab';
}

export function pickerLabels() {
  return EN_UI
    ? { title: 'Choose what to share', tab: EDGE ? 'Microsoft Edge tab' : 'Chrome Tab', window: 'Window', screen: 'Entire Screen', sysAudio: 'Also share system audio', tabAudio: 'Also share tab audio', share: 'Share', cancel: 'Cancel' }
    : { title: 'Elija qué desea compartir', tab: EDGE ? 'Pestaña de Microsoft Edge' : 'Pestaña de Chrome', window: 'Ventana', screen: 'Toda la pantalla', sysAudio: 'Compartir también el audio del sistema', tabAudio: 'Compartir también el audio de la pestaña', share: 'Compartir', cancel: 'Cancelar' };
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const q = (t) => ui`«${esc(t)}»`;

// Dibujo simplificado del selector del navegador, con los pasos numerados en el lugar donde hay que pulsar.
function pickerMock(kind, L) {
  const byTab = kind === 'tab';
  const mk = (n) => `<b class="mk" data-mk="${n}">${n}</b>`;
  const tabs = [
    `<span class="${byTab ? 'on' : ''}">${esc(L.tab)}${byTab ? mk(2) : ''}</span>`,
    `<span>${esc(L.window)}</span>`,
    `<span class="${byTab ? '' : 'on'}">${esc(L.screen)}${byTab ? '' : mk(2)}</span>`,
  ].join('');
  const body = byTab
    ? '<div class="pk-list"><span></span><span class="on"></span><span></span></div>'
    : '<div class="pk-thumb"><i></i><u></u></div>';
  return `<div class="pk" aria-hidden="true">
    <div class="pk-title">${esc(L.title)}</div>
    <div class="pk-tabs">${tabs}</div>
    <div class="pk-body">${body}</div>
    <div class="pk-foot">
      <span class="pk-audio"><span class="pk-switch"></span>${esc(byTab ? L.tabAudio : L.sysAudio)}${mk(3)}</span>
      <span class="pk-btns"><span class="pk-btn">${esc(L.cancel)}</span><span class="pk-btn pri">${esc(L.share)}${mk(4)}</span></span>
    </div>
  </div>`;
}

// Contenido del paso «Compartir el sonido del equipo» para este navegador.
export function renderShareGuide(root, kind = shareKind()) {
  const L = pickerLabels();
  if (kind === 'none') {
    root.innerHTML = `<p class="guide-lead">${ui`Este navegador no permite compartir el sonido del equipo.`}</p>
      <p>${ui`Abra Interpreter Pro en <strong>Google Chrome</strong> o <strong>Microsoft Edge</strong>, o utilice solo el micrófono.`}</p>`;
    return;
  }
  const steps = kind === 'tab'
    ? [
      ui('Pulse <strong>Compartir el sonido</strong> (botón inferior).'),
      ui`En la ventana del navegador, elija ${q(L.tab)} y, en la lista, la pestaña donde se oye la llamada o el vídeo.`,
      ui`Compruebe que ${q(L.tabAudio)} esté activado.`,
      ui`Pulse ${q(L.share)}.`,
    ]
    : [
      ui('Pulse <strong>Compartir el sonido</strong> (botón inferior).'),
      ui`En la ventana del navegador, elija ${q(L.screen)} y haga clic en la imagen de su pantalla.`,
      ui`Active ${q(L.sysAudio)}. <span class="muted">Viene desactivado: sin este paso no se recibe ningún sonido.</span>`,
      ui`Pulse ${q(L.share)}.`,
    ];
  const notes = [];
  if (kind === 'mac') {
    notes.push(ui`Requiere macOS 14.2 o posterior y Chrome 142 o posterior. La primera vez, macOS solicita permiso para la grabación de pantalla y el audio del sistema: concédalo y, si se le indica, vuelva a abrir Chrome. En versiones anteriores, elija ${q(L.tab)} para compartir el sonido de una pestaña, por ejemplo una reunión abierta en el navegador.`);
  }
  if (kind === 'tab') {
    notes.push(ui('En este sistema, el navegador solo comparte el sonido de una pestaña. Para el sonido de otras aplicaciones, seleccione en Ajustes una entrada «Monitor» o un cable virtual.'));
  }
  notes.push(ui('Solo se utiliza el sonido: la imagen de la pantalla no se graba ni sale del equipo. Mientras se comparte, el navegador muestra un aviso que puede ocultar; para terminar, pulse Finalizar.'));
  root.innerHTML = `${pickerMock(kind, L)}
    <ol class="guide-steps">${steps.map((s, i) => `<li data-step-n="${i + 1}"><span>${s}</span></li>`).join('')}</ol>
    ${notes.map((n) => `<p class="hint">${n}</p>`).join('')}`;
}

// Qué falló y qué corregir, con los mismos nombres que muestra el selector.
export function shareErrorText(reason, kind = shareKind()) {
  const L = pickerLabels();
  const tabOnly = kind === 'tab';
  switch (reason) {
    case 'cancel': return ui('No se compartió nada. Pulse «Compartir el sonido» para intentarlo de nuevo.');
    case 'window': return tabOnly
      ? ui`Se eligió una ventana, que no incluye el sonido. Elija ${q(L.tab)} (paso 2).`
      : ui`Se eligió una ventana, que no incluye el sonido. Elija ${q(L.screen)} (paso 2) y active ${q(L.sysAudio)} (paso 3).`;
    case 'tab': return tabOnly
      ? ui`La pestaña se compartió sin sonido. Active ${q(L.tabAudio)} (paso 3) antes de pulsar ${q(L.share)}.`
      : ui`Se eligió una pestaña sin sonido. Para el sonido de todo el equipo, elija ${q(L.screen)} (paso 2) y active ${q(L.sysAudio)} (paso 3).`;
    case 'noaudio': return tabOnly
      ? ui`Falta el sonido: elija ${q(L.tab)} y active ${q(L.tabAudio)} (paso 3).`
      : ui`Falta el sonido: active ${q(L.sysAudio)} (paso 3) antes de pulsar ${q(L.share)}.`;
    case 'blocked': return MAC
      ? ui('macOS no permitió la captura. Abra Ajustes del Sistema → Privacidad y seguridad → Grabación de pantalla y audio del sistema, active Google Chrome y vuelva a abrir Chrome.')
      : ui('El sistema operativo no permitió compartir la pantalla. Revise los permisos de privacidad del sistema.');
    case 'gesture': return ui('El navegador no abrió la ventana para compartir. Pulse «Compartir el sonido» de nuevo.');
    case 'ended': return ui('Se dejó de compartir la pantalla antes de empezar. Pulse «Compartir el sonido» para compartirla de nuevo.');
    case 'unsupported': return ui('Este navegador no permite compartir el sonido del equipo. Utilice Google Chrome o Microsoft Edge.');
    default: return ui('No se pudo compartir el sonido del equipo. Pulse «Compartir el sonido» para intentarlo de nuevo.');
  }
}

// Paso del dibujo que hay que resaltar tras un error.
export function shareErrorStep(reason) {
  return { window: 2, tab: 2, noaudio: 3 }[reason] || 0;
}
