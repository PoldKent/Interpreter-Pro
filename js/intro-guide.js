// Primeros pasos: instrucciones básicas con dibujos, como las guías de VB-Cable y de compartir la pantalla.
// Se muestran en la pantalla de inicio (mientras se descargan los modelos, la primera vez) y en el diálogo
// «Instrucciones» del pie de la portada. Una página por paso; los números naranjas marcan dónde pulsar.

export const PROGRAM_ZIP = 'https://github.com/PoldKent/Interpreter-Pro/releases/latest/download/InterpreterPro-Windows.zip';

const mk = (n) => `<b class="mk">${n}</b>`;
const steps = (list) => `<ol class="guide-steps">${list.map((s) => `<li><span>${s}</span></li>`).join('')}</ol>`;
const ic = {
  mic: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
  spk: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  copy: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
};

// Páginas según el equipo: en el teléfono no hay sonido del equipo ni ventana flotante; el programa para Windows
// solo se ofrece en Windows y fuera del propio programa.
export function introPages({ mobile = false, win = false, program = false } = {}) {
  const pages = [
    { id: 'fuente', title: mobile ? 'Acerque el equipo' : 'Qué escuchar', render: () => pageSource(mobile) },
    { id: 'empezar', title: 'Iniciar', render: () => pageStart(mobile) },
    { id: 'copiar', title: 'Leer y copiar', render: () => pageCopy(mobile) },
  ];
  if (!mobile) pages.push({ id: 'flotante', title: 'Ventana flotante', render: pageFloat });
  if (win && !program) pages.push({ id: 'programa', title: 'Programa para Windows', render: pageProgram });
  return pages;
}

// Barra de pasos (1 2 3 …) y la página elegida.
export function renderIntro(el, pages, n) {
  const i = Math.max(0, Math.min(pages.length - 1, n));
  el.innerHTML = `<ol class="cable-steps intro-steps" style="grid-template-columns:repeat(${pages.length},1fr)" aria-label="Pasos">${pages.map((p, k) => (
    `<li><button type="button" data-intro-page="${k}"${k === i ? ' aria-current="step"' : ''} class="${k < i ? 'done' : ''}"><b>${k + 1}</b><span>${p.title}</span></button></li>`)).join('')}</ol>`
    + `<div class="intro-page">${pages[i].render()}</div>`;
  return i;
}

// Dibujo simplificado de la propia aplicación (tema oscuro), con los números donde hay que pulsar.
const app = (inner, cls = '') => `<div class="app-mock ${cls}" aria-hidden="true">${inner}</div>`;

function pageSource(mobile) {
  if (mobile) {
    return `<section class="cable-page">
      <h3>Acerque el teléfono a quien habla</h3>
      <p class="muted">En teléfonos y tabletas, el navegador solo permite usar el micrófono.</p>
      <div class="mocks">${app(`<div class="am-phone"><span class="am-mic">${ic.mic}</span><span class="am-waves"><i></i><i></i><i></i></span></div>`, 'narrow')}</div>
      ${steps([
    'Coloque el teléfono cerca de la persona que habla o del altavoz de la llamada.',
    'Cuando el navegador lo pida, pulse <strong>«Permitir»</strong> para usar el micrófono.',
  ])}
    </section>`;
  }
  const opt = (icons, name, sub, on, n) => `<div class="am-opt${on ? ' on' : ''}"><span class="am-ico">${icons}</span><span><b>${name}</b><small>${sub}</small></span>${n ? mk(n) : ''}</div>`;
  return `<section class="cable-page">
    <h3>Elija qué desea subtitular</h3>
    <p class="muted">Se elige una sola vez y se recuerda. También puede cambiarlo en Ajustes › Audio.</p>
    <div class="mocks">${app(`<div class="am-title">¿Qué desea subtitular?</div>
      ${opt(ic.spk, 'El sonido del equipo', 'Llamadas, reuniones y vídeos que se oyen en este equipo.', false, 0)}
      ${opt(ic.spk + ic.mic, 'El sonido del equipo y el micrófono', 'Las dos partes de una conversación.', true, 2)}
      ${opt(ic.mic, 'Solo el micrófono', 'Su voz o la de las personas cercanas.', false, 0)}`, 'narrow')}
      <div class="intro-aside">
        <p class="intro-tip"><strong>Para interpretar una llamada</strong>, elija «El sonido del equipo y el micrófono»: así se subtitula tanto a usted como a la otra persona.</p>
        <p class="intro-tip">El inglés y el español se reconocen a la vez: no hace falta elegir el idioma.</p>
      </div>
    </div>
    ${steps([
    'La primera vez que pulse <strong>«Iniciar»</strong>, Interpreter Pro pregunta qué desea subtitular. Después puede cambiarlo con «Cambiar», junto a la fuente de audio de la portada.',
    'Elija la opción que corresponda a su caso; la habitual para llamadas es <strong>«El sonido del equipo y el micrófono»</strong>.',
  ])}
  </section>`;
}

function pageStart(mobile) {
  const meters = `<div class="am-meters"><span class="am-meter">${ic.mic}Micrófono<i style="--l:.7"></i></span>${mobile ? '' : `<span class="am-meter">${ic.spk}Sonido del equipo<i style="--l:.45"></i></span>`}${mk(2)}</div>`;
  return `<section class="cable-page">
    <h3>Pulse Iniciar</h3>
    <p class="muted">Los subtítulos aparecen mientras se habla, palabra por palabra.</p>
    <div class="mocks">${app(`<div class="am-center"><span class="am-start"><span class="am-play"></span>Iniciar${mk(1)}</span>${meters}<span class="am-status">Escuchando…</span></div>`, 'narrow')}
      <div class="intro-aside">
        ${mobile ? '' : `<div class="am-share"><span class="am-switch"></span>Compartir también el audio del sistema${mk(3)}</div>
        <p class="intro-tip">Si no tiene VB-Cable ni el programa para Windows, el navegador pide <strong>compartir la pantalla</strong> para oír el sonido del equipo: active esta opción. Solo se usa el sonido; la imagen no sale del equipo.</p>`}
      </div>
    </div>
    ${steps([
    'Pulse <strong>«Iniciar»</strong>.',
    'Las barras de colores se mueven cuando llega sonido: Interpreter Pro ya está escuchando.',
    ...(mobile ? [] : ['Si aparece la ventana para compartir la pantalla, elija «Toda la pantalla», active <strong>«Compartir también el audio del sistema»</strong> y pulse «Compartir».']),
    'Con <strong>«Pausar»</strong> deja de escuchar y con «Reanudar» sigue en el mismo registro. Para terminar, pulse <strong>«Finalizar»</strong>: el texto queda guardado en el Registro.',
  ])}
  </section>`;
}

function pageCopy(mobile) {
  return `<section class="cable-page">
    <h3>Lea y copie el texto</h3>
    <p class="muted">El texto se puede seleccionar y copiar en cualquier momento, también mientras se sigue escribiendo.</p>
    <div class="mocks">${app(`<div class="am-bar"><span class="am-h">Todo el texto</span><span class="am-copy">${ic.copy}Copiar texto${mk(1)}</span></div>
      <div class="am-lines">
        <p><span class="am-tag">EN</span>Can you tell me your date of birth?</p>
        <p><span class="am-tag">ES</span><span class="am-sel">Sí, el doce de marzo de mil novecientos ochenta.${mk(2)}</span></p>
        <p class="am-live"><span class="am-tag">EN</span>And what medication are you taking</p>
      </div>`)}</div>
    ${steps([
    'Pulse <strong>«Copiar texto»</strong> para copiar todo el texto, sin etiquetas ni horas.',
    mobile ? 'O mantenga pulsada una frase para seleccionarla y elija «Copiar».'
      : 'O seleccione solo una parte con el ratón y pulse <kbd>Ctrl</kbd> + <kbd>C</kbd>.',
    'Péguelo donde lo necesite, por ejemplo en un traductor, con <kbd>Ctrl</kbd> + <kbd>V</kbd>.',
  ])}
    <p class="hint">La línea que aún se está escribiendo aparece con un cursor parpadeante; al terminar la frase, la corrige y la fija.</p>
  </section>`;
}

function pageFloat() {
  return `<section class="cable-page">
    <h3>Subtítulos siempre a la vista</h3>
    <p class="muted">La ventana flotante queda por encima de las demás aplicaciones, por ejemplo, sobre la llamada.</p>
    <div class="mocks">${app(`<div class="am-desk">
        <div class="am-call"><div class="am-call-bar">Llamada</div><div class="am-faces"><span></span><span></span></div></div>
        <div class="am-float"><p><span class="am-tag">EN</span>How long have you had the pain?</p><p><span class="am-tag">ES</span>Desde hace tres días.</p>${mk(2)}</div>
      </div>`, 'wide')}</div>
    ${steps([
    'Pulse <strong>«Ventana flotante»</strong> en la barra superior, antes de iniciar o en cualquier momento.',
    'Mueva la ventana y cambie su tamaño arrastrando sus bordes. El tamaño de la letra se ajusta en Ajustes › Subtítulos.',
    'Para volver a ver los subtítulos en la ventana principal, pulse «Acoplar» o, de nuevo, «Ventana flotante».',
  ])}
  </section>`;
}

function pageProgram() {
  const zip = `<div class="win" aria-hidden="true"><div class="win-title">Descargas</div>
    <div class="win-files tall zip">
      <div class="win-file on"><span class="fi">🗜</span>InterpreterPro-Windows.zip${mk(2)}</div>
    </div>
    <div class="win-menu"><span>Abrir</span><span class="on">Extraer todo…</span><span class="sep"></span><span>Propiedades</span></div>
  </div>`;
  const folder = `<div class="win" aria-hidden="true"><div class="win-title">InterpreterPro</div>
    <div class="win-files">
      <div class="win-file"><span class="fi">📁</span>datos</div>
      <div class="win-file on"><span class="fi am-exe"></span><b>InterpreterPro.exe</b>${mk(3)}</div>
      <div class="win-file"><span class="fi">📄</span>LEEME.txt</div>
    </div>
  </div>`;
  return `<section class="cable-page">
    <h3>Programa para Windows (opcional)</h3>
    <p class="muted">La misma aplicación, con dos ventajas: escucha el sonido de los altavoces <strong>sin compartir la pantalla ni instalar VB-Cable</strong> y, en Windows 11, usa también Live Captions para que el texto aparezca antes. No se instala nada.</p>
    <a class="dl-btn" href="${PROGRAM_ZIP}" rel="noopener">⬇ Descargar el programa para Windows${mk(1)}</a>
    <div class="mocks">${zip}${folder}</div>
    ${steps([
    'Pulse <strong>«Descargar el programa para Windows»</strong>. Se descarga un archivo ZIP de unos 65 MB.',
    'Haga clic derecho en <strong>InterpreterPro-Windows.zip</strong>, elija «Extraer todo…» y pulse «Extraer».',
    'En la carpeta que se abre, haga doble clic en <strong>InterpreterPro.exe</strong>. Si Windows muestra un aviso azul, pulse «Más información» y después «Ejecutar de todas formas».',
  ])}
    <p class="hint">Requiere Windows 10 (versión 2004 o posterior) o Windows 11. El historial, los ajustes y los modelos se guardan en la carpeta «datos», junto al programa. El programa se actualiza solo.</p>
  </section>`;
}
