// Copiar texto al portapapeles. Primero con la API del portapapeles; si el navegador la bloquea (página sin https,
// permisos, algunos navegadores de teléfono o ventanas integradas), con la copia clásica desde un cuadro de texto
// oculto. Devuelve true si se copió.
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch (e) { /* se prueba la copia clásica */ }
  const prev = document.activeElement;
  const sel = getSelection();
  const ranges = [];
  for (let i = 0; i < sel.rangeCount; i++) ranges.push(sel.getRangeAt(i));
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.setAttribute('aria-hidden', 'true');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;';
  document.body.append(ta);
  ta.focus({ preventScroll: true });
  ta.select();
  ta.setSelectionRange(0, text.length); // iPhone y iPad
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  sel.removeAllRanges();
  for (const r of ranges) sel.addRange(r);
  if (prev && prev.focus) prev.focus({ preventScroll: true });
  return ok;
}
