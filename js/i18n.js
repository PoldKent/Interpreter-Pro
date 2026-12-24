// Idioma de la interfaz (menús, avisos y ayuda): español o inglés. No tiene que ver con el idioma que se transcribe.
//
// Los textos se escriben en español en el código, y el propio texto es la clave de su traducción (js/i18n-en.js):
//   ui('Iniciar')                        texto fijo
//   ui`Se descargaron ${n} archivos`     con datos: la clave es «Se descargaron {0} archivos»
// Los de las páginas (index.html, prueba.html) se traducen al cargarlas, trozo a trozo. Si falta una traducción se ve
// el texto en español. bench/interfaz/claves.mjs comprueba que no falte ninguna.
//
// Se elige con los botones «Español / English» (pantalla de inicio, pie de la portada y Ajustes) y la página se recarga.
import EN from './i18n-en.js';

const KEY = 'ip.ui.lang'; // también en index.html y prueba.html, para no mostrar un instante el español
const inWorker = typeof document === 'undefined';
function chosen() {
  // Los procesos en segundo plano no tienen localStorage: el idioma llega en su nombre (workerOpts).
  if (inWorker) return typeof self !== 'undefined' && self.name === 'ui-en' ? 'en' : 'es';
  try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'es'; } catch (e) { return 'es'; }
}
export const UI_LANG = chosen();
export const LOCALE = UI_LANG === 'en' ? 'en-US' : 'es';
export const HELP_PAGE = UI_LANG === 'en' ? 'help.html' : 'ayuda.html';
export const workerOpts = () => ({ type: 'module', name: `ui-${UI_LANG}` });
const dict = UI_LANG === 'en' ? EN : null;

const has = (k) => Object.prototype.hasOwnProperty.call(dict, k);
export function ui(s, ...vals) {
  if (typeof s === 'string') return dict && has(s) ? dict[s] : s;
  const key = s.reduce((a, part, i) => `${a}{${i - 1}}${part}`);
  const text = dict && has(key) ? dict[key] : key;
  return text.replace(/\{(\d+)\}/g, (_, i) => String(vals[i]));
}
// Detalles que envía el programa para Windows, siempre en español: «inglés y español · micrófono activado…».
export const uiParts = (s) => String(s || '').split(' · ').map((p) => ui(p)).join(' · ');
// Decimales: coma en español, punto en inglés.
export const dec = (s) => (UI_LANG === 'en' ? String(s) : String(s).replace('.', ','));

// Guarda el idioma elegido. Se ve al recargar la página.
export const savedLang = () => { try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'es'; } catch (e) { return UI_LANG; } };
export function saveLang(lang) { try { localStorage.setItem(KEY, lang); return true; } catch (e) { return false; } }

const ATTRS = ['title', 'aria-label', 'placeholder', 'content'];
export const squash = (s) => s.replace(/\s+/g, ' ').trim();
// Textos de una página: { node | el + attr, key }. translate="no" deja fuera un elemento.
export function* pageTexts(root) {
  for (const n of root.childNodes) {
    if (n.nodeType === 3) { const key = squash(n.data); if (/\p{L}{2}|\p{L}$/u.test(key)) yield { node: n, key }; continue; }
    if (n.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(n.tagName) || n.getAttribute('translate') === 'no') continue;
    for (const attr of ATTRS) {
      if (attr === 'content' && n.getAttribute('name') !== 'description') continue;
      const v = n.getAttribute(attr);
      if (v && /\p{L}{2}/u.test(v)) yield { el: n, attr, key: squash(v) };
    }
    yield* pageTexts(n.tagName === 'TEMPLATE' ? n.content : n);
  }
}
function translatePage() {
  for (const t of [...pageTexts(document.documentElement)]) {
    if (!has(t.key)) continue;
    if (t.attr) t.el.setAttribute(t.attr, dict[t.key]);
    else { const [, a, z] = t.node.data.match(/^(\s*)[^]*?(\s*)$/); t.node.data = (a ? ' ' : '') + dict[t.key] + (z ? ' ' : ''); }
  }
  for (const a of document.querySelectorAll('a[href^="ayuda.html"]')) a.setAttribute('href', a.getAttribute('href').replace('ayuda.html', HELP_PAGE));
  for (const a of document.querySelectorAll('a[data-href-en]')) a.href = a.dataset.hrefEn;
}
if (!inWorker) {
  if (dict) translatePage();
  document.documentElement.lang = UI_LANG;
  document.documentElement.classList.remove('ui-wait');
}
