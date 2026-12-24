// Actualización del programa Interpreter Pro para Windows (windows/InterpreterPro/Updater.cs). La parte web se
// actualiza sola porque el programa carga la página publicada; los archivos del programa los descarga él mismo del
// último release de GitHub y los cambia dentro de su propia carpeta. Aquí solo se avisa y se ofrece reiniciar.
// Nunca se reinicia en medio de una sesión: mientras se transcribe, el botón no aparece y la versión nueva se
// instala al cerrar el programa.

import { ui } from './i18n.js';
export const PROGRAM_PAGE = 'https://github.com/PoldKent/Interpreter-Pro/releases/latest';

export function setupProgramUpdate(bridge, busy) {
  if (!bridge.available) return;
  let bar = null;
  let dismissed = false;
  let timer = 0;

  const render = (u) => {
    if (dismissed || !u || (u.state !== 'ready' && u.state !== 'manual')) return;
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'upd-bar';
      bar.setAttribute('role', 'status');
      bar.innerHTML = `<span></span><button type="button" class="primary small-btn" data-upd="go"></button><button type="button" class="ghost small-btn" data-upd="later">${ui`Más tarde`}</button>`;
      bar.addEventListener('click', (e) => {
        const b = e.target.closest('[data-upd]');
        if (!b) return;
        if (b.dataset.upd === 'later') { dismissed = true; bar.hidden = true; clearInterval(timer); return; }
        const cur = bridge.update;
        if (!cur) return;
        if (cur.state === 'manual') window.open(cur.url || PROGRAM_PAGE, '_blank', 'noopener');
        else if (!busy()) { b.disabled = true; b.textContent = ui('Reiniciando…'); bridge.send({ type: 'upd-apply' }); }
      });
      document.body.append(bar);
    }
    const v = u.version ? ` (${u.version})` : '';
    const go = bar.querySelector('[data-upd="go"]');
    if (u.state === 'manual') {
      bar.firstElementChild.textContent = ui`Hay una versión nueva del programa para Windows${v}. Esta carpeta no permite actualizarlo automáticamente: descárguelo de nuevo y conserve la carpeta «datos».`;
      go.textContent = ui('Descargar');
      go.hidden = false;
    } else {
      const now = busy();
      bar.firstElementChild.textContent = now
        ? ui`Hay una versión nueva del programa para Windows${v}. Se instalará al cerrar el programa o al detener la transcripción.`
        : ui`Hay una versión nueva del programa para Windows${v}. Se instalará al cerrar el programa.`;
      go.textContent = ui('Reiniciar y actualizar');
      go.hidden = now;
    }
    bar.hidden = false;
    // Mientras se transcribe, el botón se oculta; se vuelve a mostrar al detener.
    clearInterval(timer);
    if (u.state === 'ready') timer = setInterval(() => render(bridge.update), 2000);
  };

  bridge.onUpdate = render;
  if (bridge.update) render(bridge.update);
}
