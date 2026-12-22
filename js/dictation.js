// Escritura de los datos dictados: correos (kds40@yahoo.com), teléfonos (305-555-0198), códigos postales y números de
// calle y de apartamento, en inglés y en español. Solo cambia la forma de lo que el motor ya reconoció: junta las
// cifras y las letras que se oyeron. Si falta una cifra, falta también en el resultado; nunca se completa.
// Lo dudoso se deja con las palabras oídas. Se aplica al mostrar el texto (en vivo y definitivo); aplicarlo dos veces
// da lo mismo que una. Sin dependencias del navegador: bench/dictado/reglas.mjs lo prueba con Node.js.

import { NATO, PROVIDERS, isAsking, isDictating } from './dictation-words.js';

const list = (t) => t.trim().split(/\s+/);
const fold = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const table = (t, from, step = 1) => list(t).map((x, i) => [x, from + i * step]);

// Palabras de cifra por idioma (sin acentos).
const NUM = {
  en: {
    unit: new Map([...table('zero one two three four five six seven eight nine', 0), ['oh', 0]]),
    teen: new Map(table('ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen', 10)),
    tens: new Map(table('twenty thirty forty fifty sixty seventy eighty ninety', 20, 10)),
    hundreds: new Map(), hundred: 'hundred', thousand: 'thousand',
    repeat: { double: 2, triple: 3 },
    sound: { for: 4, to: 2, too: 2, o: 0 }, // suenan igual que una cifra: solo valen entre cifras
  },
  es: {
    unit: new Map([...table('cero uno dos tres cuatro cinco seis siete ocho nueve', 0), ['un', 1]]),
    teen: new Map([...table('diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve', 10), ['veintiun', 21]]),
    tens: new Map(table('treinta cuarenta cincuenta sesenta setenta ochenta noventa', 30, 10)),
    hundreds: new Map([['cien', 100], ['ciento', 100], ...table('doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos', 200, 100)]),
    hundred: null, thousand: 'mil',
    repeat: { doble: 2, triple: 3 },
    sound: {},
  },
};
// Nombres de las letras en español (solo se usan dentro de un correo).
const ES_LETTER = Object.fromEntries('be:b ce:c de:d efe:f ge:g hache:h jota:j ka:k ele:l eme:m ene:n pe:p cu:q erre:r ere:r ese:s te:t uve:v ve:v equis:x ye:y zeta:z'.split(' ').map((x) => x.split(':')));

const TLD = new Set(list('com net org edu gov'));
const TLD_MORE = new Set(list('mx es co us io info biz ar cl pe ve do pr gt hn sv cr pa ec bo uy py ca uk'));
const AT = { en: new Set(['at']), es: new Set(['arroba', 'aroba', 'arrova', 'arrobas', 'arrobat', 'barroba', 'darroba']) };
// Así suele salir «at» cuando se oye mal; solo vale entre un dato deletreado y un servicio de correo conocido.
const AT_WEAK = new Set(list('an and in a it hat had'));
const JOIN = { dot: '.', punto: '.', underscore: '_', dash: '-', hyphen: '-', guion: '-', subguion: '_' };
// Palabras que no forman parte del nombre de un correo: ahí empieza.
const STOP = new Set(list(`is its it it's that's this his the my your our email e-mail mail emails address addresses to and or was be use as so ok okay yes yeah no
  you can me us him her them in on up look find sign log logged login go went website site page here there we they i for with of from by send sent write
  es el la los las mi su tu correo correos electronico sera seria este esta ese esa si y o a al en con por para que lo le escribeme escriba mande envie pagina sitio entre fue un una`));
const STREET = new Set(list('street st avenue ave road rd drive dr boulevard blvd lane ln court ct way place circle highway terrace parkway trail square'));
const UNIT = new Set(list('apartment apt unit suite room apartments apartamento apartamentos departamento depto interior apto'));
const COMPASS = new Set(list('north south east west northwest northeast southwest southeast'));

const CTX = {
  phone: /\b(phone|telephone|cell|mobile|number|numbers|call (me|you|us|him|her|back)|reach (me|you|us)|text me|fax|telefono|celular|movil|numero|llam(ar|e|a|o)\w*|marcar|marque|whatsapp)\b/,
  id: /\b(zip|code|codigo|postal|extension|ext|last four|ultimos cuatro|account|cuenta|member|id|ticket|case|caso|order|orden|poliza|policy|numero|social security|seguro social)\W*(number |code |postal |de \w+ |is |es |el |its )*\W*$/,
  address: /\b(address|addresses|i live|we live|direccion|vivo en|vive en|domicilio|calle|avenida)\b/,
  email: /\b(e-?mails?|correos?)\b/,
};

function tokenize(text) {
  return text.split(/\s+/).filter(Boolean).map((raw) => {
    const m = raw.match(/^([("'«¿¡]*)(.*?)([)"'»,.;:!?…]*)$/);
    return { pre: m[1], core: m[2], post: m[3], w: fold(m[2]) };
  });
}
const show = (t) => t.pre + t.core + t.post;
const joinTokens = (toks) => toks.map(show).join(' ');
const mk = (core, from, to) => ({ pre: from.pre, core, post: to.post, w: fold(core), done: true });

// ---------- Cifras ----------
// Lee un número en la posición i. Devuelve { s: cifras, next, kind } o null. kind: 'digit' (una cifra dicha suelta),
// 'pair' (treinta y cuatro), 'big' (con cientos o miles: es una cantidad completa) o 'num' (ya venía en cifras).
function readNumber(t, i, lang) {
  const N = NUM[lang], x = t[i];
  if (!x || x.done || x.pre) return null;
  const w = x.w;
  if (/^\d$/.test(w)) return { s: w, next: i + 1, kind: 'digit' };
  if (/^\d(-\d)+$/.test(w)) return { s: w.replace(/-/g, ''), next: i + 1, kind: 'digit', many: true };
  if (/^\d+(-\d+)*$/.test(w)) return { s: w.replace(/-/g, ''), next: i + 1, kind: 'num' };
  if (N.repeat[w] && t[i + 1] && N.unit.has(t[i + 1].w)) return { s: String(N.unit.get(t[i + 1].w)).repeat(N.repeat[w]), next: i + 2, kind: 'digit', many: true };
  const small = (j) => { // 0-99
    const y = t[j]; if (!y || y.done) return null;
    const c = y.w;
    if (N.unit.has(c)) return { v: N.unit.get(c), next: j + 1, d: 1 };
    if (N.teen.has(c)) return { v: N.teen.get(c), next: j + 1, d: 2 };
    const h = c.split('-');
    if (h.length === 2 && N.tens.has(h[0]) && N.unit.get(h[1]) > 0) return { v: N.tens.get(h[0]) + N.unit.get(h[1]), next: j + 1, d: 2 };
    if (N.tens.has(c)) {
      const v = N.tens.get(c);
      let k = j + 1;
      if (lang === 'es') { if (!(t[k] && t[k].w === 'y' && !y.post)) return { v, next: j + 1, d: 2 }; k++; }
      const u = t[k] && !t[k].done ? N.unit.get(t[k].w) : undefined;
      if (u > 0 && t[k].w !== 'oh') return { v: v + u, next: k + 1, d: 2 };
      return { v, next: j + 1, d: 2 };
    }
    return null;
  };
  // Cantidades con cientos o miles («one hundred twenty three», «mil doscientos treinta y cuatro»).
  const group = (j) => { // 0-999 (o 1100-9900 con «hundred»)
    const c = t[j] && !t[j].done ? t[j].w : '';
    if (N.hundreds.has(c)) { const r = small(j + 1); return r ? { v: N.hundreds.get(c) + r.v, next: r.next, big: true } : { v: N.hundreds.get(c), next: j + 1, big: true }; }
    const a = small(j);
    if (!a) return null;
    if (N.hundred && t[a.next] && t[a.next].w === N.hundred) {
      let k = a.next + 1; if (t[k] && t[k].w === 'and') k++;
      const r = t[a.next].post ? null : small(k);
      return r ? { v: a.v * 100 + r.v, next: r.next, big: true } : { v: a.v * 100, next: a.next + 1, big: true };
    }
    return a;
  };
  let g = w === N.thousand && lang === 'es' ? { v: 1, next: i, big: true } : group(i);
  if (!g) return null;
  if (t[g.next] && t[g.next].w === N.thousand && (g.big || g.d)) {
    const r = t[g.next].post ? null : group(g.next + 1);
    g = r ? { v: g.v * 1000 + r.v, next: r.next, big: true } : { v: g.v * 1000, next: g.next + 1, big: true };
  }
  if (g.big) return { s: String(g.v), next: g.next, kind: 'big' };
  return { s: g.d === 1 ? String(g.v) : String(g.v).padStart(2, '0'), next: g.next, kind: g.d === 1 ? 'digit' : 'pair' };
}

// Números seguidos desde i (los signos que pone el motor entre cifras no cuentan).
function readRun(t, i, lang, link = true) {
  const parts = []; let j = i, linked = false;
  for (;;) {
    const n = readNumber(t, j, lang);
    if (n) { parts.push(n); j = n.next; continue; }
    if (!parts.length) return null;
    const x = t[j], after = x && !x.done && readNumber(t, j + 1, lang);
    // «for», «to» y «o» entre dos cifras sueltas, con otra cifra más alrededor: «nine for eight», «two to six».
    const alike = x && NUM[lang].sound[x.w];
    if (alike !== undefined && after && after.kind === 'digit' && parts[parts.length - 1].kind === 'digit' && (parts.length > 1 || readNumber(t, after.next, lang))) {
      parts.push({ s: String(alike), next: j + 1, kind: 'digit', alike: true }); j++; continue;
    }
    // «seis y dos nueve», «cero a cinco»: al enlazar las cifras se oye una «y» o una «a» que nadie dijo. Solo en un
    // dato largo (5 cifras o más): «de tres a cinco» se queda como está.
    if (link && lang === 'es' && x && /^[ya]$/.test(x.w) && !x.pre && !x.post && after && after.kind === 'digit' && parts[parts.length - 1].kind === 'digit') { linked = true; j++; continue; }
    break;
  }
  const s = parts.map((p) => p.s).join('');
  if (linked && s.length < 5) return readRun(t, i, lang, false);
  return { parts, next: j, s, single: parts.every((p) => p.kind === 'digit') };
}

const phoneShape = (s) => (s.length === 10 ? `${s.slice(0, 3)}-${s.slice(3, 6)}-${s.slice(6)}` : s.length === 11 && s[0] === '1' ? `1-${phoneShape(s.slice(1))}` : s.length === 7 ? `${s.slice(0, 3)}-${s.slice(3)}` : s);
// «Uno, dos, tres» y «dos, tres, cuatro» suelen ser una cuenta o «dos o tres veces», no un dato.
const counting = (s) => s.length <= 3 && [...s].every((c, i) => !i || +c === +s[i - 1] + 1);

function numbers(t, lang, before) {
  const out = [];
  for (let i = 0; i < t.length;) {
    const run = readRun(t, i, lang);
    if (!run) { out.push(t[i++]); continue; }
    const s = run.s, n = s.length, last = t[run.next - 1];
    const prevWord = out.length ? out[out.length - 1].w : '';
    const near = fold(`${before} ${joinTokens(out)}`).slice(-90);
    const own = fold(joinTokens(out)).slice(-90);
    const id = CTX.id.test(near), phone = CTX.phone.test(near), address = CTX.address.test(near);
    const more = /\d$/.test(before) && !out.length; // sigue un dato que quedó a medias en la línea anterior
    const big = run.parts.some((p) => p.kind === 'big');
    const numerals = run.parts.some((p) => p.kind === 'num');
    let text = null;
    if (UNIT.has(prevWord) || (!out.length && /\b(apartment|apt|suite|apartamento|departamento|depto)\W*$/.test(fold(before)))) {
      // Apartamento: número y letra («four B» → 4B).
      const x = t[run.next];
      if (n <= 5) {
        if (x && !last.post && /^[A-H]$/.test(x.core)) { out.push(mk(s + x.core, t[i], x)); i = run.next + 1; continue; }
        text = s;
      }
    } else if (run.parts.length === 1 && run.parts[0].kind === 'num') text = null; // ya está escrito en cifras
    else if (big) text = run.parts.length === 1 && (/^numero$/.test(prevWord) || streetAt(t, run.next, lang, true)) ? s : null;
    else {
      const street = lang === 'en' && n <= 5 ? streetAt(t, run.next, lang) : 0;
      // «thirty four or seventy two Main Street»: el número quedó partido por una palabra mal oída.
      const broken = out.length > 1 && !out[out.length - 1].post && readNumber(out, out.length - 2, lang);
      if (street && !broken && (n >= 3 || (n === 2 && address))) text = s;
      else if (numerals) { if ((n === 10 || n === 11) && run.parts.length <= 6) text = s; }
      else if (run.single) { if ((n >= 4 && (id || phone || address || more || !s.startsWith('123'))) || (n === 3 && (id || phone || address || more) && !counting(s))) text = s; }
      else if (n >= 7 || (id && n >= 3) || (more && n >= 4) || (address && n >= 5)) text = s;
      if (text && !street && !(id && !phone) && (n >= 10 || phone || CTX.phone.test(own))) text = phoneShape(text);
      if (text && street) {
        out.push(mk(text, t[i], last));
        for (let k = run.next; k < run.next + street; k++) out.push({ ...t[k], core: t[k].core.charAt(0).toUpperCase() + t[k].core.slice(1) });
        i = run.next + street; continue;
      }
    }
    if (text != null) out.push(mk(text, t[i], last)); else for (let k = i; k < run.next; k++) out.push(t[k]);
    i = run.next;
  }
  return out;
}

// ¿Sigue el nombre de una calle? Devuelve cuántas palabras ocupa hasta «Street», «Avenue»… (0 si no).
function streetAt(t, i, lang) {
  if (lang !== 'en') return 0;
  for (let k = 0; k < 5 && t[i + k]; k++) {
    const x = t[i + k];
    if (k && STREET.has(x.w)) return k + 1;
    if (x.done || !/^[a-z'.]+$/.test(x.w) || (STOP.has(x.w) || /^(cars?|people|blocks?|miles?|minutes?|hours?|days?|times?|years?|down|across)$/.test(x.w)) || (x.post && !COMPASS.has(x.w))) return 0;
  }
  return 0;
}

// «apartment to zip code», «apartment for, zip code»: la cifra sonó como «to» o «for».
function unitSounds(t, lang) {
  if (lang !== 'en') return;
  for (let i = 1; i + 1 < t.length; i++) {
    const v = NUM.en.sound[t[i].w];
    if (v && UNIT.has(t[i - 1].w) && !t[i - 1].post && t[i + 1].w === 'zip') { t[i].core = String(v); t[i].w = t[i].core; }
  }
}

// ---------- Correos y páginas ----------
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j - 1] + (a[i - 1] !== b[j - 1]), row[j] + 1, next[j - 1] + 1);
    row = next;
  }
  return row[b.length];
}
// Servicios que existen y se parecen a otro: no se tocan.
const REAL = new Set(list('mail ymail email zmail gmx me mac'));
const HEARD = { yahu: 'yahoo', yohu: 'yahoo', yaju: 'yahoo', jamail: 'gmail', gimail: 'gmail', jimail: 'gmail', gemail: 'gmail', germail: 'gmail', jotmail: 'hotmail' };
// «hotmill.com» o «outloop.com» después de «at»: el servicio de correo conocido que se diferencia en una letra (o en
// dos, si el nombre es largo). Las demás páginas se dejan como se oyeron.
function provider(domain) {
  const m = domain.match(/^([a-z-]+)\.com$/);
  if (!m || REAL.has(m[1])) return null;
  if (PROVIDERS.includes(m[1])) return m[1];
  if (HEARD[m[1]]) return HEARD[m[1]];
  let best = null;
  for (const p of PROVIDERS) {
    if (p.length < 5) continue;
    const d = distance(m[1], p);
    if (d <= (p.length >= 7 && m[1].length >= 7 ? 2 : 1) && (!best || d < best.d)) best = { p, d };
  }
  return best && best.p;
}

// «yahoo dot com», «gmail punto com» y «empresa punto com punto mx» en una sola palabra.
function domains(t, lang) {
  const out = [];
  const dot = (x) => x && !x.done && (x.w === 'dot' || x.w === 'punto');
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    // «atyahoo.com», «arrobagmail.com»: la palabra «at» quedó pegada.
    const glued = x.w.match(/^(at|arroba)([a-z]+\.com)$/);
    if (glued && PROVIDERS.includes(glued[2].slice(0, -4))) {
      out.push({ pre: x.pre, core: glued[1], post: '', w: glued[1] }, { pre: '', core: glued[2], post: x.post, w: glued[2] });
      continue;
    }
    const prev = out[out.length - 1];
    if (dot(x) && t[i + 1] && prev && !prev.done) {
      const tld = t[i + 1].w;
      const mail = out.slice(-5).some((y) => AT[lang].has(y.w));
      if ((TLD.has(tld) && /^[a-z0-9.-]{2,}$/.test(prev.w) && !STOP.has(prev.w)) || (TLD_MORE.has(tld) && /[a-z]/.test(prev.w) && (mail || /\.(com|co|org|gob|edu)$/.test(prev.w)) && !STOP.has(prev.w))) {
        prev.core = `${prev.core}.${tld}`.toLowerCase(); prev.w = fold(prev.core); prev.post = t[i + 1].post; i++; continue;
      }
    }
    out.push({ ...x });
  }
  return out;
}
const isDomain = (w) => /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,4}$/.test(w);

// Una pieza del nombre de un correo que termina en la posición j (hacia atrás). { s, from, code } o null.
function localPiece(t, j, lang, start) {
  const x = t[j];
  if (!x || j < start || x.done) return null;
  const w = x.w;
  // «guion bajo», «raya baja», «guion medio», «raya al piso».
  if (/^baj[oa]$/.test(w) && j > start && /^(guion|raya)$/.test(t[j - 1].w)) return { s: '_', from: j - 1, join: true };
  if (w === 'medio' && j > start && t[j - 1].w === 'guion') return { s: '-', from: j - 1, join: true };
  if (w === 'piso' && j > start + 1 && t[j - 1].w === 'al' && t[j - 2].w === 'raya') return { s: '_', from: j - 2, join: true };
  if (JOIN[w]) return { s: JOIN[w], from: j, join: true };
  // Deletreo con ejemplo: «B as in boy», «V de Victor».
  for (const [words, gap] of [[['as', 'in'], 2], [['like'], 1], [['for'], 1], [['de'], 1]]) {
    const k = j - gap - 1;
    if (k < start || !words.every((v, i) => t[k + 1 + i].w === v)) continue;
    const l = /^[a-z]$/.test(t[k].w) ? t[k].w : lang === 'es' ? ES_LETTER[t[k].w] : null;
    if (l && w[0] === l && w.length > 1) return { s: l, from: k, code: true };
  }
  // Número: el más largo que termina justo aquí.
  for (let k = Math.max(start, j - 3); k <= j; k++) {
    const n = readNumber(t, k, lang);
    if (n && n.next === j + 1 && n.kind !== 'big') return { s: n.s, from: k, code: true, digit: true };
  }
  if (NATO[w] && lang === 'en') return { s: NATO[w], from: j, code: true, nato: true, word: w };
  if (/^[a-z]$/.test(w)) return { s: w, from: j, code: true, letter: true, weak: 'aeiouy'.includes(w) };
  if (/^([A-ZÑ][.,-]?){2,8}$/.test(x.core)) return { s: w.replace(/[^a-z]/g, ''), from: j, code: true, letter: true };
  if (lang === 'es' && ES_LETTER[w]) return { s: ES_LETTER[w], from: j, code: true, weak: true };
  if (STOP.has(w)) return null;
  if (/^[a-z][a-z0-9]*([._-][a-z0-9]+)*$/.test(w)) return { s: w, from: j, plain: true };
  return null;
}

function emails(t, lang, before) {
  for (let d = 1; d < t.length; d++) {
    // «arroba hotmail», sin decir «punto com»: se une sin añadir lo que no se dijo.
    const bare = !t[d].done && PROVIDERS.includes(t[d].w);
    if (t[d].done || !(bare || isDomain(t[d].w))) continue;
    const known = bare ? t[d].w : provider(t[d].w);
    let a = d - 1;
    // «arroba el gmail.com», «arroba de gmail.com».
    if (lang === 'es' && known && a > 0 && /^(el|de|a|la)$/.test(t[a].w) && AT.es.has(t[a - 1].w)) a--;
    const near = fold(`${before} ${joinTokens(t.slice(0, a + 1))}`).slice(-140);
    const cue = CTX.email.test(near);
    let end = a - 1, sure = AT[lang].has(t[a].w) || AT.es.has(t[a].w);
    if (!sure) {
      // Falta «at» o salió otra palabra: solo si hay un dato deletreado justo antes de un servicio de correo.
      if (!cue || !known) continue;
      if (!AT_WEAK.has(t[a].w)) end = a;
      const p = localPiece(t, end, lang, 0);
      if (!p || p.weak || !(p.code || /[._]/.test(p.s))) continue;
    }
    const pieces = []; let j = end, plain = 0, stopped = false;
    while (j >= 0 && pieces.length < 16) {
      // «for» y «to» antes de una cifra del correo y después de otra pieza: «Charlie for three», «Sierra for zero».
      const nextP = pieces[0], alike = NUM[lang].sound[t[j].w];
      const prior = j > 0 ? localPiece(t, j - 1, lang, 0) : null;
      let p;
      if (alike !== undefined && nextP && nextP.digit && prior && prior.code && !prior.weak) p = { s: String(alike), from: j, code: true, digit: true };
      // «…seven to at yahoo.com»: detrás de una cifra y justo antes de «at».
      else if (alike !== undefined && !nextP && sure && prior && prior.digit) p = { s: String(alike), from: j, code: true, digit: true };
      else p = localPiece(t, j, lang, 0);
      // Una vocal suelta o «de», «te»… solo es una letra si tiene otra letra o cifra al lado.
      if (p && p.weak && !(nextP && nextP.code) && !(prior && prior.code && !prior.weak)) p = null;
      if (p && p.weak && STOP.has(t[j].w) && !(prior && prior.code)) p = null;
      if (!p) { stopped = STOP.has(t[j].w); break; }
      // Palabras enteras seguidas («maria lopez noventa y dos») solo si antes se anunció el correo.
      if (p.plain && nextP && nextP.plain && (!cue || ++plain > 2)) break;
      // Un punto cierra la frase anterior, salvo entre piezas deletreadas.
      if (nextP && /[.!?;:]/.test(t[j].post) && !p.code) break;
      pieces.unshift(p); j = p.from - 1;
    }
    // Empieza por un signo («raya baja, TX, raya baja…»): falta la primera parte.
    if (!pieces.length || pieces[0].join || pieces[pieces.length - 1].join) continue;
    // Una sola palabra del abecedario internacional es un nombre («mike at gmail.com»), no una letra.
    if (pieces.filter((p) => p.nato).length === 1) for (const p of pieces) if (p.nato) { p.s = p.word; p.code = false; }
    // En inglés «at» es muy común («look at yahoo.com»): hace falta que se hable de un correo o un nombre con cifras o signos.
    const spelled = pieces.some((p) => p.code || p.join || /[0-9._]/.test(p.s));
    if (t[a].w === 'at' && !cue && !(spelled && known)) continue;
    // Dudoso: una palabra entera mezclada con letras deletreadas, o pegada detrás de una cifra («ninety ones»), suele ser
    // una cifra o una letra mal oída. Y si antes del nombre quedan letras o cifras sueltas, falta un trozo. En esos
    // casos se deja lo que se oyó, sin darle aspecto de correo correcto.
    const odd = (q) => q && !q.join && (q.nato || (q.letter && !q.weak)); // letra pegada, sin signo en medio
    const spelt = pieces.some((p) => p.nato);
    if (pieces.some((p, k) => p.plain && !/[0-9._-]/.test(p.s) && (spelt || odd(pieces[k - 1]) || odd(pieces[k + 1]) || (k && pieces[k - 1].digit)))) continue;
    const loose = (k) => k >= 0 && (NATO[t[k].w] || /^[b-df-hj-np-tv-xz]$/.test(t[k].w) || readNumber(t, k, lang)) && !/[.!?]/.test(t[k].post);
    const first = pieces[0].from;
    if (loose(first - 1) || (stopped && !/^(is|es|it's|its)$/.test(t[first - 1].w) && loose(first - 2))) continue;
    const local = pieces.map((p) => p.s).join('');
    // Solo cifras: es el final de un correo cuyo principio quedó en otra frase o no se reconoció.
    if (/^\d+$/.test(local)) continue;
    if (!/^[a-z0-9]+([._-]+[a-z0-9]+)*$/.test(local)) continue;
    const from = pieces[0].from, domain = known && !bare ? `${known}.com` : t[d].w;
    t.splice(from, d - from + 1, mk(`${local}@${domain}`, t[from], t[d]));
    d = from;
  }
  return t;
}

// Tres o más palabras del abecedario internacional seguidas: «Kilo Delta Sierra, four zero» → KDS40.
function spelling(t, lang) {
  if (lang !== 'en') return t;
  const out = [];
  for (let i = 0; i < t.length;) {
    let j = i;
    while (t[j] && !t[j].done && NATO[t[j].w]) j++;
    if (j - i < 3) { out.push(t[i++]); continue; }
    let s = t.slice(i, j).map((x) => NATO[x.w]).join('').toUpperCase();
    // Las cifras que siguen («…Sierra, four zero», «…Sierra for zero») son parte del mismo dato.
    let run = readRun(t, j, lang);
    const alike = !run && t[j] ? NUM.en.sound[t[j].w] : undefined;
    if (alike !== undefined && t[j].w !== 'to') { const r = readRun(t, j + 1, lang); if (r && r.single) run = { ...r, s: alike + r.s }; }
    if (run && run.single && run.s.length <= 8) { s += run.s; j = run.next; }
    out.push(mk(s, t[i], t[j - 1])); i = j;
  }
  return out;
}

// Texto con los datos dictados en su formato. before: lo último que se dijo antes de esta frase (para saber que estas
// cifras son la continuación de un teléfono o la respuesta a «¿cuál es su correo?»).
export function formatDictation(text, lang, before = '') {
  if (!text || !NUM[lang]) return text || '';
  const prev = before.slice(-160);
  let t = domains(tokenize(text), lang);
  t = emails(t, lang, prev);
  t = spelling(t, lang);
  unitSounds(t, lang);
  t = numbers(t, lang, prev);
  return joinTokens(t);
}

// ¿Se está en medio de un dato? Mientras sea así, la frase no se corta en las pausas cortas entre grupos de cifras.
// text: texto en vivo de la frase; before: la frase anterior.
export function midDictation(text, lang, before = '') {
  const tail = (text || '').slice(-90);
  if (!tail) return false;
  if (/\.(com|net|org|edu)\W*$/i.test(tail)) return false; // correo o página completos
  const f = formatDictation(text, lang, before);
  if (/(^|\D)1?-?\d{3}-\d{3}-\d{4}\W*$/.test(f)) return false; // teléfono completo
  if (isAsking(tail, lang)) return false;
  return isDictating(tail, lang) || (/\d\W*$/.test(f.slice(-6)) && isDictating(before.slice(-90), lang));
}
