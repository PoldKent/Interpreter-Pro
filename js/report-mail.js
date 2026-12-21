// Enviar por correo los informes de las pruebas (prueba.html y prueba-traduccion.html) a la dirección del proyecto
// (petición de PolKent, 21-12-2026). El navegador no puede adjuntar archivos a un correo, así que:
//   1. se descarga el informe completo como archivo, para adjuntarlo;
//   2. se copia al portapapeles, para pegarlo si el archivo no se adjunta;
//   3. se abre un correo nuevo con la dirección, el asunto y el informe en el cuerpo (recortado si es muy largo,
//      porque los enlaces mailto: largos fallan en algunos programas de correo).
// Además se ofrece abrirlo en Gmail, para quien usa el correo en el navegador y no tiene un programa de correo.

export const REPORT_EMAIL = 'pol.d.kent@gmail.com';
const MAX_BODY = 1800; // caracteres del informe dentro del enlace

function bodyOf(text, file) {
  const intro = 'Hola:\n\nAdjunto el informe de la prueba de Interpreter Pro.\n\n';
  if (text.length <= MAX_BODY) return intro + text;
  return intro + `El informe completo se descargó en el archivo «${file}» y se copió al portapapeles: adjunte el archivo o pegue el informe aquí (Ctrl + V).\n\nInicio del informe:\n\n${text.slice(0, MAX_BODY)}\n…`;
}

export function mailtoUrl(subject, text, file) {
  return `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyOf(text, file))}`;
}
export function gmailUrl(subject, text, file) {
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(REPORT_EMAIL)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyOf(text, file))}`;
}

function saveFile(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// Prepara el envío y devuelve un texto que explica qué ocurrió. El correo se abre lo primero, todavía dentro del
// clic (después de un await, el navegador podría bloquear la ventana nueva).
export async function sendReport({ subject, text, file, type = 'text/plain', gmail = false }) {
  if (gmail) window.open(gmailUrl(subject, text, file), '_blank', 'noopener');
  else location.href = mailtoUrl(subject, text, file);
  saveFile(file, text, type);
  let copied = false;
  try {
    await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => setTimeout(() => no(new Error('sin respuesta')), 1500))]);
    copied = true;
  } catch (e) { /* sin permiso para el portapapeles */ }
  return `Se abrió un correo nuevo para ${REPORT_EMAIL}. Adjunte el archivo «${file}» (está en la carpeta Descargas)${copied ? ' o pegue el informe, que ya está copiado' : ''} y pulse Enviar.`
    + (gmail ? '' : ' Si no se abrió ningún programa de correo, pulse «Abrir en Gmail».');
}

// Botones «Enviar por correo» y «Abrir en Gmail» con su aviso, dentro de `box`. `get()` devuelve
// { subject, text, file, type } en el momento del clic.
export function mountReportMail(box, get) {
  box.classList.add('mail-box');
  box.innerHTML = `<p class="nota">También puede enviar el informe por correo a <strong>${REPORT_EMAIL}</strong>.</p>
    <button type="button" data-mail="app">✉ Enviar por correo</button>
    <button type="button" data-mail="gmail">Abrir en Gmail</button>
    <p class="nota mail-st" role="status" hidden></p>`;
  const st = box.querySelector('.mail-st');
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-mail]');
    if (!b) return;
    const r = get();
    st.hidden = false;
    if (!r || !r.text) { st.textContent = 'Todavía no hay ningún informe. Termine primero la prueba.'; return; }
    st.textContent = await sendReport({ ...r, gmail: b.dataset.mail === 'gmail' });
  });
}
