// «Buscar actualizaciones» (Ajustes › Versión y actualizaciones): comprueba en el
// momento, sin esperar al aviso automático,
// - la página: lee el número de versión de index.html publicado (sin caché) y lo compara con el de esta página;
//   si hay una nueva, «Actualizar ahora» recarga la página (nunca en medio de una transcripción);
// - el programa para Windows (0.7 o posterior): le pide que mire ya el último release de GitHub (mensaje
//   upd-check). Si hay versión nueva, la descarga y la ofrece con el aviso de siempre (js/program-update.js).
import { ui } from './i18n.js';
import { atLeast } from './lc-bridge.js';
import { PROGRAM_PAGE } from './program-update.js';

// Versión publicada de la página (por ejemplo «1.3.1»), o null si no se pudo leer.
export async function publishedVersion(fetchImpl = fetch) {
  const r = await fetchImpl(`./index.html?comprobar=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(ui`respuesta ${r.status} del servidor`);
  const m = (await r.text()).match(/id="app-version">v(\d+\.\d+\.\d+)/);
  return m ? m[1] : null;
}

export function setupUpdateCheck({ $, bridge, current, busy }) {
  const btn = $('upd-check'), apply = $('upd-apply'), out = $('upd-status'), versions = $('upd-versions');
  if (!btn) return { check() {} };
  let web = '', program = '', checking = false, newWeb = '';

  const showVersions = () => {
    const p = bridge.info && bridge.info.version;
    versions.textContent = ui`Interpreter Pro v${current}${p ? ui` · Programa para Windows ${p}` : ''}`;
  };
  const render = () => {
    const lines = [web, program].filter(Boolean);
    out.hidden = !lines.length;
    out.textContent = lines.join(' ');
    apply.hidden = !newWeb;
    if (newWeb) {
      const now = busy();
      apply.disabled = now;
      apply.title = now ? ui('Detenga la transcripción para actualizar la página.') : '';
      apply.textContent = now ? ui('Actualizar (al detener)') : ui('Actualizar ahora');
    }
  };

  // Progreso y resultado del programa para Windows.
  bridge.onCheck = (u) => {
    const v = u.version ? ` ${u.version}` : '';
    program = {
      checking: ui('Buscando una versión nueva del programa para Windows…'),
      downloading: ui`Descargando el programa para Windows${v}…`,
      none: ui`El programa para Windows está al día${v ? ui` (versión${v})` : ''}.`,
      ready: ui`El programa para Windows${v} ya está descargado: pulse «Reiniciar y actualizar» en el aviso de la parte inferior o se instalará solo al cerrar el programa.`,
      manual: ui`Hay una versión nueva del programa para Windows${v}, pero esta carpeta no permite actualizarlo solo: descárguelo de ${u.url || PROGRAM_PAGE} y conserve la carpeta «datos».`,
      error: ui`No se pudo comprobar el programa para Windows${u.detail ? ` (${u.detail})` : ''}. Se volverá a intentar solo dentro de 6 horas.`,
    }[u.state] || program;
    render();
  };

  const check = async () => {
    if (checking) return;
    checking = true;
    btn.disabled = true;
    web = ui('Buscando actualizaciones…'); program = ''; newWeb = '';
    showVersions();
    render();
    if (bridge.available) {
      const info = await bridge.hello();
      showVersions();
      if (info && atLeast(info.version, '0.7.0')) bridge.send({ type: 'upd-check' });
      else if (info) program = ui`Este programa para Windows (${info.version || ui('versión anterior a la 0.7')}) busca versiones nuevas solo al abrirse y cada 6 horas; la próxima versión del programa ya incluye este botón.`;
    }
    try {
      const v = await publishedVersion();
      if (!v) web = ui('No se encontró el número de versión publicado.');
      else if (atLeast(current, v)) web = ui`La aplicación está al día (v${current}).`;
      else { newWeb = v; web = ui`Hay una versión nueva de la aplicación: v${v} (esta página es la v${current}).`; }
    } catch (e) {
      web = ui`No se pudo comprobar la versión de la aplicación (${navigator.onLine === false ? ui('sin conexión a Internet') : (e && e.message) || e}).`;
    }
    checking = false;
    btn.disabled = false;
    render();
  };

  btn.addEventListener('click', check);
  apply.addEventListener('click', () => { if (!busy()) location.reload(); });
  // El botón «Actualizar» se habilita al detener la transcripción.
  setInterval(() => { if (newWeb) render(); }, 2000);
  bridge.hello().then(showVersions);
  showVersions();
  return { check };
}
