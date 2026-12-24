// Interfaz en inglés: comprueba que cada texto de la aplicación tiene su traducción en js/i18n-en.js, con los mismos
// datos ({0}, {1}…), y que no sobra ninguna. Uso: node bench/interfaz/claves.mjs [--lista]   (sin dependencias)
//   --lista: escribe en JSON las claves sin traducir, para añadirlas.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EN = (await import('../../js/i18n-en.js')).default;
const keys = new Map(); // clave -> dónde se usa
const add = (k, where) => { if (!keys.has(k)) keys.set(k, where); };
const unescape = (s) => s.replace(/\\(u\{[^}]+\}|u[\da-fA-F]{4}|[^])/g, (_, c) => (c[0] === 'u' && c.length > 1 ? String.fromCodePoint(parseInt(c.replace(/[u{}]/g, ''), 16)) : { n: '\n', t: '\t' }[c] || c));

// Lee una plantilla desde su acento grave inicial: { key, end }. Las que lleva dentro se leen aparte.
function template(src, i) {
  let key = '', n = 0;
  for (i++; src[i] !== '`'; i++) {
    if (src[i] === '\\') { key += src.slice(i, i + 2); i++; continue; }
    if (src[i] === '$' && src[i + 1] === '{') { key += `{${n++}}`; i = expression(src, i + 2); continue; }
    key += src[i];
  }
  return { key: unescape(key), end: i };
}
// Avanza hasta la llave que cierra ${…}.
function expression(src, i) {
  for (let depth = 0; ; i++) {
    const c = src[i];
    if (c === '`') i = template(src, i).end;
    else if (c === "'" || c === '"') { for (i++; src[i] !== c; i++) if (src[i] === '\\') i++; }
    else if (c === '{') depth++;
    else if (c === '}' && !depth--) return i;
  }
}
for (const f of fs.readdirSync(path.join(ROOT, 'js')).filter((x) => x.endsWith('.js') && !x.startsWith('i18n'))) {
  const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
  for (const m of src.matchAll(/\bui(`|\('((?:[^'\\\n]|\\.)*)'\))/g)) {
    add(m[1] === '`' ? template(src, m.index + 2).key : unescape(m[2]), `js/${f}:${src.slice(0, m.index).split('\n').length}`);
  }
}
// Textos de las páginas, con las mismas reglas que pageTexts() de js/i18n.js (los trozos de texto y cuatro atributos).
const VOID = /^(meta|link|input|br|img|hr|source)$/;
const entities = (s) => s.replace(/&nbsp;/g, '\u00a0').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const squash = (s) => entities(s).replace(/\s+/g, ' ').trim();
for (const f of ['index.html', 'prueba.html']) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/<!--[^]*?-->/g, '\0').replace(/<(script|style)\b[^>]*>[^]*?<\/\1>/g, '');
  const open = []; // elementos abiertos; true si están dentro de translate="no"
  for (const [tok] of src.matchAll(/<[^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*>|[^<\0]+/g)) {
    const off = open.length ? open[open.length - 1] : false;
    if (tok[0] !== '<') { const k = squash(tok); if (!off && /\p{L}{2}|\p{L}$/u.test(k)) add(k, f); continue; }
    if (tok[1] === '!') continue;
    if (tok[1] === '/') { open.pop(); continue; }
    const no = off || /\stranslate="no"/.test(tok);
    if (!no) for (const [, a, v] of tok.matchAll(/\s(title|aria-label|placeholder|content)="([^"]*)"/g)) if ((a !== 'content' || /name="description"/.test(tok)) && /\p{L}{2}/u.test(v)) add(squash(v), f);
    if (!VOID.test(tok.match(/^<([\w-]+)/)[1]) && !tok.endsWith('/>')) open.push(no);
  }
}
// Detalles que envía el programa para Windows (uiParts en js/lc-bridge.js).
for (const f of ['AudioRoute', 'LcPair', 'SpeakerCapture', 'Updater']) {
  const src = fs.readFileSync(path.join(ROOT, `windows/InterpreterPro/${f}.cs`), 'utf8');
  for (const line of src.split('\n').filter((l) => /SetState|Report\(|Retry\(|=> "|\?\? "|Salida de audio|Entrada de audio/.test(l))) {
    for (const [, v] of line.matchAll(/"((?:[^"\\]|\\.)*)"/g)) if (/ /.test(v.trim()) && /^[\p{L} ·]+$/u.test(v.trim()) && !/^[A-Z][a-z]+ [A-Z]/.test(v)) add(v.replace(/^ · /, ''), `${f}.cs`);
  }
}

const slots = (s) => (s.match(/\{\d+\}/g) || []).sort().join();
const missing = [...keys].filter(([k]) => !(k in EN)), extra = Object.keys(EN).filter((k) => !keys.has(k));
const wrong = Object.keys(EN).filter((k) => slots(k) !== slots(EN[k]) || /^\s/.test(k) !== /^\s/.test(EN[k]) || /\s$/.test(k) !== /\s$/.test(EN[k]) || (k.match(/<\/?\w+/g) || []).sort().join() !== (EN[k].match(/<\/?\w+/g) || []).sort().join());
if (process.argv.includes('--lista')) { console.log(JSON.stringify(missing.map(([k]) => k), null, 0)); process.exit(0); }
const anchors = (f) => [...fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/<details class="tema" id="([^"]+)"/g)].map((m) => m[1]).join();
let fails = 0;
const check = (ok, msg, list = []) => { console.log(`${ok ? 'BIEN ' : 'FALLO'} ${msg}`); if (!ok) { fails++; for (const x of list.slice(0, 40)) console.log(`   ${x}`); } };
check(keys.size > 800, `se leen los textos de la interfaz (${keys.size})`);
check(!missing.length, `todos tienen traducción al inglés`, missing.map(([k, w]) => `${w}  ${JSON.stringify(k)}`));
check(!extra.length, 'no sobra ninguna traducción', extra.map((k) => JSON.stringify(k)));
check(!wrong.length, 'cada traducción conserva los datos, las etiquetas HTML y los espacios', wrong.map((k) => JSON.stringify(k)));
check(fs.existsSync(path.join(ROOT, 'help.html')) && anchors('ayuda.html') === anchors('help.html'), 'la ayuda en inglés (help.html) tiene los mismos temas que ayuda.html');
process.exit(fails ? 1 : 0);
