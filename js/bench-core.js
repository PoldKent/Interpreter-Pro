// Núcleo de la prueba de precisión, común al navegador y al banco de pruebas en Node: corte de frases, normalización
// del texto y tasa de error frente a la transcripción de referencia. No toca el DOM ni la red.

export const SEGMENTATION = { sensitivity: 6, silenceMs: 400, minSeconds: 1.5, longPauseMs: 900, maxSeconds: 6 };

// Cifras escritas con letras, en inglés o en español, para que «55» y «fifty five» cuenten igual (Live Captions escribe
// cifras; Kroko, palabras; la referencia, palabras). De 0 a 999 999. Mismo código en el programa de Windows (Wer.cs).
const EN_1 = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const EN_10 = ',,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
const ES_1 = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve'.split(' ');
const ES_10 = ',,,treinta,cuarenta,cincuenta,sesenta,setenta,ochenta,noventa'.split(',');
const ES_100 = ',ciento,doscientos,trescientos,cuatrocientos,quinientos,seiscientos,setecientos,ochocientos,novecientos'.split(',');
function enNum(n) {
  if (n < 20) return EN_1[n];
  if (n < 100) return EN_10[Math.floor(n / 10)] + (n % 10 ? ' ' + EN_1[n % 10] : '');
  if (n < 1000) return EN_1[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + enNum(n % 100) : '');
  return enNum(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + enNum(n % 1000) : '');
}
function esNum(n) {
  if (n < 30) return ES_1[n];
  if (n < 100) return ES_10[Math.floor(n / 10)] + (n % 10 ? ' y ' + ES_1[n % 10] : '');
  if (n === 100) return 'cien';
  if (n < 1000) return ES_100[Math.floor(n / 100)] + (n % 100 ? ' ' + esNum(n % 100) : '');
  const k = Math.floor(n / 1000);
  return (k === 1 ? 'mil' : esNum(k) + ' mil') + (n % 1000 ? ' ' + esNum(n % 1000) : '');
}
export function spellNumbers(text, lang) {
  // «11:00» o «23:00 h» se leen como la hora sola: el «:00» y la «h» no se pronuncian.
  return (text || '').replace(/(\d{1,2}):00(\s*h\b\.?)?/gi, '$1').replace(/\d+/g, (m) => { const n = Number(m); return n < 1e6 ? ' ' + (lang === 'es' ? esNum(n) : enNum(n)) + ' ' : m; });
}
// Abreviaturas que unos escriben y otros no («Dr.» / «Doctor»).
const ABBR = { dr: 'doctor', mr: 'mister', st: 'saint' };

// Normaliza para comparar: minúsculas, sin tildes (salvo la ñ), sin signos, en una lista de palabras.
export function words(text) {
  const d = (text || '').toLowerCase().normalize('NFD');
  let out = '';
  for (const ch of d) {
    const c = ch.codePointAt(0);
    // Se conservan las letras base y la ñ (U+0303 sobre la n ya se separó); se quitan los demás diacríticos.
    if (c >= 0x300 && c <= 0x36f) { if (c === 0x303) out += '~'; continue; }
    out += ch;
  }
  out = out.replace(/n~/g, 'ñ').replace(/[^a-z0-9ñ ]+/g, ' ');
  return out.split(/\s+/).filter(Boolean).map((w) => ABBR[w] || w);
}

// Tasa de error de palabra (WER) entre referencia e hipótesis, con el detalle de sustituciones,
// inserciones y borrados. Distancia de edición por palabras (Levenshtein), memoria O(n).
export function wer(refText, hypText) {
  const r = words(refText), h = hypText && typeof hypText === 'object' ? hypText : words(hypText);
  const H = Array.isArray(h) ? h : words(hypText);
  const n = r.length, m = H.length;
  let prev = new Int32Array(m + 1), cur = new Int32Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  // op: 0 igual, 1 sustitución, 2 inserción, 3 borrado — solo para contar.
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    for (let j = 1; j <= m; j++) {
      const sub = prev[j - 1] + (r[i - 1] === H[j - 1] ? 0 : 1);
      const ins = cur[j - 1] + 1;
      const del = prev[j] + 1;
      cur[j] = Math.min(sub, ins, del);
    }
    [prev, cur] = [cur, prev];
  }
  const dist = prev[m];
  // Recuento aproximado de tipos: recorrido hacia atrás no guardado (coste O(nm) de memoria); basta el total.
  return { dist, refWords: n, hypWords: m, rate: n ? dist / n : (m ? 1 : 0) };
}

// WER corregido del perfil con tarjeta gráfica: a partir de las frases de Kroko (corr, con su audio) y la decisión
// Kroko/Whisper (chooser), arma la transcripción corregida y la puntúa por idioma, igual que bench-core puntúa Kroko.
export function correctedWer({ corr, chooser, whisper, segments }) {
  const lines = [];
  for (const ph of corr) {
    const wh = whisper.get(ph.id) || { text: '', lang: '' };
    chooser.note(ph.kroko.parts && ph.kroko.parts.length ? ph.kroko.parts : [{ lang: ph.kroko.lang }]);
    const chosen = chooser.choose(ph.kroko, wh, true, ph.end != null ? ph.end : null);
    const parts = chosen.parts && chosen.parts.length ? chosen.parts : [{ text: (chosen.parts && chosen.parts.length > 1 ? chosen.parts.map((p) => p.text).join(' ') : chosen.text) || '', lang: chosen.lang }];
    for (const part of parts) if (part.text) lines.push({ text: spellNumbers(part.text, part.lang), lang: part.lang });
  }
  const hypAll = lines.map((l) => l.text).join(' ');
  const hypBy = { en: lines.filter((l) => l.lang === 'en').map((l) => l.text).join(' '), es: lines.filter((l) => l.lang === 'es').map((l) => l.text).join(' ') };
  const refAll = segments.map((s) => s.text).join(' ');
  const refBy = { en: segments.filter((s) => s.lang === 'en').map((s) => s.text).join(' '), es: segments.filter((s) => s.lang === 'es').map((s) => s.text).join(' ') };
  return { text: hypAll, wer: { global: wer(refAll, hypAll), en: wer(refBy.en, hypBy.en), es: wer(refBy.es, hypBy.es) }, trusted: chooser.trusted, offs: chooser.offs || 0 };
}
