// Guía ilustrada de VB-Cable (Windows): escuchar el sonido del equipo sin compartir la pantalla.
// Un paso por pantalla, cada uno con el dibujo de la ventana de Windows que hay que usar y los números
// en el lugar donde hay que pulsar, como en la guía para compartir la pantalla (share-guide.js).
// Configuración: «CABLE Input» como dispositivo de reproducción predeterminado (todo el sonido va al cable),
// «Escuchar este dispositivo» en «CABLE Output» para seguir oyéndolo, y la aplicación capta «CABLE Output».

import { ui } from './i18n.js';
// Los nombres de las ventanas aparecen en el idioma de Windows; se usa el del navegador como aproximación.
const EN_UI = /^en\b/i.test(navigator.language || '');

export function cableLabels() {
  return EN_UI
    ? {
      sound: 'Sound', playback: 'Playback', recording: 'Recording', sounds: 'Sounds', comms: 'Communications',
      configure: 'Configure', setDefault: 'Set Default', props: 'Properties', ok: 'OK', cancel: 'Cancel', apply: 'Apply',
      run: 'Run', open: 'Open:', browse: 'Browse...', speakers: 'Speakers', headphones: 'Headphones', mic: 'Microphone',
      defaultDev: 'Default Device', ready: 'Ready', general: 'General', listen: 'Listen', levels: 'Levels', advanced: 'Advanced',
      listenThis: 'Listen to this device', propsOf: 'CABLE Output Properties', openItem: 'Open', runAdmin: 'Run as administrator',
      extract: 'Extract All', extractBtn: 'Extract',
    }
    : {
      sound: 'Sonido', playback: 'Reproducción', recording: 'Grabación', sounds: 'Sonidos', comms: 'Comunicaciones',
      configure: 'Configurar', setDefault: 'Predeterminar', props: 'Propiedades', ok: 'Aceptar', cancel: 'Cancelar', apply: 'Aplicar',
      run: 'Ejecutar', open: 'Abrir:', browse: 'Examinar...', speakers: 'Altavoces', headphones: 'Auriculares', mic: 'Micrófono',
      defaultDev: 'Dispositivo predeterminado', ready: 'Listo', general: 'General', listen: 'Escuchar', levels: 'Niveles', advanced: 'Opciones avanzadas',
      listenThis: 'Escuchar este dispositivo', propsOf: 'Propiedades: CABLE Output', openItem: 'Abrir', runAdmin: 'Ejecutar como administrador',
      extract: 'Extraer todo', extractBtn: 'Extraer',
    };
}

export const CABLE_URL = 'https://vb-audio.com/Cable/';
export const CABLE_PAGES = 4;

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const q = (t) => ui`«${esc(t)}»`;
const mk = (n, cls = '') => `<b class="mk${cls ? ' ' + cls : ''}">${n}</b>`;
const steps = (list) => `<ol class="guide-steps">${list.map((s, i) => `<li data-step-n="${i + 1}"><span>${s}</span></li>`).join('')}</ol>`;

// Una fila de la lista de dispositivos del panel Sonido.
function dev(icon, name, driver, state, { on = false, ok = false, n = 0 } = {}) {
  return `<div class="win-dev${on ? ' on' : ''}"><span class="win-ico">${icon}${ok ? '<i class="ok">✓</i>' : ''}</span>`
    + `<span><b>${esc(name)}</b><small>${esc(driver)}</small><small>${esc(state)}</small></span>${n ? mk(n) : ''}</div>`;
}
function soundWindow(L, tab, rows, btns) {
  const tabs = [L.playback, L.recording, L.sounds, L.comms].map((t, i) => `<span class="${i === tab ? 'on' : ''}">${esc(t)}</span>`).join('');
  return `<div class="win" aria-hidden="true"><div class="win-title">${esc(L.sound)}</div><div class="win-tabs">${tabs}</div>`
    + `<div class="win-panel">${rows}</div><div class="win-btns">${btns}</div></div>`;
}

// Paso 1: descargar, extraer y ejecutar el instalador como administrador.
function pageInstall(L) {
  const explorer = `<div class="win" aria-hidden="true"><div class="win-title">VBCABLE_Driver_Pack</div>
    <div class="win-files tall">
      <div class="win-file"><span class="fi">📄</span>readme</div>
      <div class="win-file"><span class="fi">⚙</span>VBCABLE_Setup</div>
      <div class="win-file on"><span class="fi">⚙</span>VBCABLE_Setup_x64</div>
      <div class="win-file"><span class="fi">📄</span>vbMmeCable64_win7</div>
    </div>
    <div class="win-menu"><span>${esc(L.openItem)}</span><span class="on">🛡 ${esc(L.runAdmin)}${mk(3)}</span><span class="sep"></span><span>${esc(L.props)}</span></div>
  </div>`;
  const installer = `<div class="win" aria-hidden="true"><div class="win-title">VB-Audio Virtual Cable</div>
    <div class="win-vb"><span class="vb-logo">VB</span><span><b>VB-CABLE Driver</b><small>Virtual Audio Cable</small></span></div>
    <div class="win-btns"><span class="win-btn pri">Install Driver${mk(4)}</span><span class="win-btn">Remove Driver</span></div>
  </div>`;
  return `<section class="cable-page">
    <h3>${ui`Instalar VB-Cable`}</h3>
    <p class="muted">${ui`Descargue el programa desde la página oficial de VB-Audio. Es gratuito.`}</p>
    <a class="dl-btn" href="${CABLE_URL}" target="_blank" rel="noopener">${ui`⬇ Abrir la página de descarga de VB-Cable`}</a>
    <div class="mocks">${explorer}${installer}</div>
    ${steps([
    ui('En la página de VB-Audio, pulse el botón de descarga de <strong>VB-CABLE Driver</strong>. Se descarga un archivo ZIP.'),
    ui`Haga clic derecho en el archivo descargado, elija ${q(L.extract)} y pulse ${q(L.extractBtn)}.`,
    ui`En la carpeta que se abre, haga clic derecho en <strong>VBCABLE_Setup_x64</strong> y elija ${q(L.runAdmin)}. Acepte el aviso de Windows.`,
    ui('Pulse <strong>«Install Driver»</strong> y espere el mensaje de instalación completada.'),
    ui('<strong>Reinicie el equipo.</strong> VB-Cable no funciona hasta reiniciar.'),
  ])}
    <p class="hint">${ui`En Windows de 32 bits, utilice «VBCABLE_Setup» en lugar de «VBCABLE_Setup_x64».`}</p>
  </section>`;
}

// Paso 2: todo el sonido del equipo va a «CABLE Input».
function pageSend(L) {
  const run = `<div class="win narrow" aria-hidden="true"><div class="win-title">${esc(L.run)}</div>
    <span class="win-ph"></span><span class="win-ph short"></span>
    <div class="win-row"><span>${esc(L.open)}</span><span class="win-input">mmsys.cpl<i></i></span></div>
    <div class="win-btns"><span class="win-btn pri">${esc(L.ok)}${mk(1)}</span><span class="win-btn">${esc(L.cancel)}</span><span class="win-btn">${esc(L.browse)}</span></div>
  </div>`;
  const playback = soundWindow(L, 0,
    dev('🔈', L.speakers, 'Realtek(R) Audio', L.defaultDev, { ok: true })
    + dev('🔈', 'CABLE Input', 'VB-Audio Virtual Cable', L.ready, { on: true, n: 2 }),
    `<span class="win-btn">${esc(L.configure)}</span><span class="win-btn split pri">${esc(L.setDefault)}${mk(3)}</span><span class="win-btn">${esc(L.props)}</span>`);
  return `<section class="cable-page">
    <h3>${ui`Enviar el sonido del equipo a VB-Cable`}</h3>
    <p class="muted">${ui`Así, Interpreter Pro recibe todo lo que suena en el equipo: llamadas, reuniones y vídeos.`}</p>
    <div class="mocks">${run}${playback}</div>
    ${steps([
    ui`Pulse las teclas <kbd>Windows</kbd> + <kbd>R</kbd>, escriba <code>mmsys.cpl</code> y pulse ${q(L.ok)}. Se abre la ventana ${q(L.sound)}.`,
    ui`En la pestaña ${q(L.playback)}, haga clic en <strong>CABLE Input</strong>.`,
    ui`Pulse ${q(L.setDefault)}.`,
  ])}
    <p class="warn">${ui`Desde este momento dejará de oír el sonido del equipo. Es normal: el paso siguiente lo devuelve a sus auriculares o altavoces. No cierre la ventana ${q(L.sound)}.`}</p>
  </section>`;
}

// Paso 3: «Escuchar este dispositivo» en «CABLE Output», para seguir oyendo el sonido.
function pageListen(L) {
  const recording = soundWindow(L, 1,
    dev('🎤', L.mic, 'Realtek(R) Audio', L.defaultDev, { ok: true })
    + dev('🎤', 'CABLE Output', 'VB-Audio Virtual Cable', L.ready, { on: true, n: 1 }),
    `<span class="win-btn">${esc(L.configure)}</span><span class="win-btn split">${esc(L.setDefault)}</span><span class="win-btn">${esc(L.props)}</span>`);
  const tabs = [L.general, L.listen, L.levels, L.advanced].map((t, i) => `<span class="${i === 1 ? 'on' : ''}">${esc(t)}${i === 1 ? mk(2) : ''}</span>`).join('');
  const props = `<div class="win" aria-hidden="true"><div class="win-title">${esc(L.propsOf)}</div><div class="win-tabs">${tabs}</div>
    <div class="win-panel">
      <div class="win-check"><span class="box">✓</span>${esc(L.listenThis)}${mk(3, 'in')}</div>
      <span class="win-ph"></span>
      <div class="win-select"><span>${esc(L.headphones)} (Realtek(R) Audio)</span>${mk(4)}</div>
      <span class="win-ph short"></span>
    </div>
    <div class="win-btns"><span class="win-btn pri">${esc(L.ok)}${mk(5)}</span><span class="win-btn">${esc(L.cancel)}</span><span class="win-btn">${esc(L.apply)}</span></div>
  </div>`;
  return `<section class="cable-page">
    <h3>${ui`Seguir oyendo el sonido`}</h3>
    <p class="muted">${ui`VB-Cable envía el sonido a Interpreter Pro y, a la vez, a sus auriculares o altavoces.`}</p>
    <div class="mocks">${recording}${props}</div>
    ${steps([
    ui`En la misma ventana ${q(L.sound)}, abra la segunda pestaña, ${q(L.recording)}, y haga doble clic en <strong>CABLE Output</strong>.`,
    ui`En la ventana que se abre, pulse la pestaña ${q(L.listen)}.`,
    ui`Marque ${q(L.listenThis)}.`,
    ui('En la lista que está justo debajo, elija sus auriculares o altavoces.'),
    ui`Pulse ${q(L.ok)}. Vuelve a oír el sonido del equipo.`,
  ])}
    <p class="hint">${ui`Su micrófono debe seguir siendo el dispositivo predeterminado de la pestaña ${q(L.recording)}, no «CABLE Output». En el paso siguiente, Interpreter Pro lo comprueba.`}</p>
  </section>`;
}

function pageCheck() {
  return `<section class="cable-page">
    <h3>${ui`Comprobar la configuración`}</h3>
    <p class="muted">${ui`Interpreter Pro busca VB-Cable y comprueba que el sonido llegue. Si el navegador solicita permiso para usar el micrófono, acéptelo: es necesario para ver la lista de dispositivos.`}</p>
  </section>`;
}

export function renderCablePage(root, n) {
  const L = cableLabels();
  root.innerHTML = [pageInstall, pageSend, pageListen, pageCheck][n](L);
}

// Nivel del sonido que llega por una entrada (CABLE Output), para comprobar que la configuración funciona.
// onHeard se llama la primera vez que se detecta sonido. Devuelve una función que detiene la medición.
export async function levelMeter(deviceId, meter, onHeard) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { deviceId: { exact: deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const ctx = new AudioContext();
  ctx.resume().catch(() => {});
  const an = ctx.createAnalyser();
  an.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Float32Array(an.fftSize);
  let raf = 0;
  let heard = false;
  let peak = 0;
  const tick = () => {
    an.getFloatTimeDomainData(buf);
    let s = 0;
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    const lvl = Math.min(1, Math.sqrt(s / buf.length) * 6);
    peak = Math.max(lvl, peak * 0.9);
    meter.style.setProperty('--lvl', peak.toFixed(3));
    if (!heard && lvl > 0.04) { heard = true; meter.dataset.heard = 'true'; if (onHeard) onHeard(); }
    raf = requestAnimationFrame(tick);
  };
  tick();
  return () => {
    cancelAnimationFrame(raf);
    stream.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => {});
    meter.style.setProperty('--lvl', '0');
    delete meter.dataset.heard;
  };
}
