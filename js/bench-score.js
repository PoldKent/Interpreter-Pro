// Puntuación de los subtítulos para la página de pruebas (prueba.html). La tasa de error sola no dice qué arreglar: aquí se
// separa lo que falta, lo que cambió y lo que sobra, se cuentan aparte las cifras y las negaciones (lo que más daño hace
// en una consulta) y se calcula si la diferencia entre dos mediciones es real o casualidad. Sin navegador.
import { words, spellNumbers } from './bench-core.js';

const set = (t) => new Set(t.split(' '));
// («t» es la negación de «don't» o «can't», que se separa al normalizar.)
// Palabras críticas, ya normalizadas (sin tildes): cifras, negaciones y lado del cuerpo. «un», «una» y «one» no cuentan
// como cifras: casi siempre son artículos o pronombres.
const CRITICAL = {
  en: set('zero two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand half twice no not never none nothing without cannot t left right'),
  es: set('cero dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve treinta cuarenta cincuenta sesenta setenta ochenta noventa cien ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos mil media no nunca nada ninguno ninguna sin jamas izquierdo izquierda derecho derecha'),
};

export const tokensOf = (segs) => segs.flatMap((s, seg) => words(spellNumbers(s.text, s.lang)).map((w) => ({ w, lang: s.lang, seg })));

// Alinea dos listas de palabras con el menor número de cambios. Devuelve [{ r, h }]: posición en cada lista, o -1.
export function align(ref, hyp) {
  const n = ref.length, m = hyp.length, W = m + 1;
  const d = new Uint16Array((n + 1) * W);
  for (let j = 0; j <= m; j++) d[j] = j;
  for (let i = 1; i <= n; i++) {
    d[i * W] = i;
    for (let j = 1; j <= m; j++) {
      const same = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      d[i * W + j] = Math.min(d[(i - 1) * W + j - 1] + same, d[(i - 1) * W + j] + 1, d[i * W + j - 1] + 1);
    }
  }
  const out = [];
  for (let i = n, j = m; i || j;) {
    const v = d[i * W + j];
    if (i && j && v === d[(i - 1) * W + j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1)) out.push({ r: --i, h: --j });
    else if (i && v === d[(i - 1) * W + j] + 1) out.push({ r: --i, h: -1 });
    else out.push({ r: -1, h: --j });
  }
  return out.reverse();
}

// segments: texto correcto [{ lang, text }]; lines: lo que se escribió [{ lang, text }].
export function detail(segments, lines) {
  if (!segments.length) return null;
  const ref = tokensOf(segments), hyp = tokensOf(lines);
  const segs = segments.map(() => ({ err: 0, n: 0 }));
  const out = { words: ref.length, lost: 0, changed: 0, extra: 0, critical: 0, criticalOk: 0, missed: [], segs };
  const swaps = new Map();
  for (const t of ref) segs[t.seg].n++;
  let at = 0;
  for (const { r, h } of align(ref.map((t) => t.w), hyp.map((t) => t.w))) {
    if (r < 0) { out.extra++; segs[at].err++; continue; }
    const t = ref[r];
    at = t.seg;
    const ok = h >= 0 && hyp[h].w === t.w;
    if (CRITICAL[t.lang].has(t.w)) { out.critical++; if (ok) out.criticalOk++; else out.missed.push(`${t.w}${h < 0 ? ' (falta)' : ` → ${hyp[h].w}`}`); }
    if (ok) continue;
    segs[at].err++;
    if (h < 0) out.lost++; else { out.changed++; const k = `${t.w} → ${hyp[h].w}`; swaps.set(k, (swaps.get(k) || 0) + 1); }
  }
  out.rate = (out.lost + out.changed + out.extra) / (ref.length || 1);
  out.margin = margin(segs);
  out.swaps = [...swaps].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => (n > 1 ? `${k} (${n})` : k));
  return out;
}

// Palabras de `base` (lo escrito en calma) que no están en `other` (lo mismo con el equipo ocupado). No necesita el texto
// correcto, así que sirve también con un audio propio.
export function missingWords(base, other) {
  const a = tokensOf(base).map((t) => t.w), b = tokensOf(other).map((t) => t.w);
  const pairs = align(a, b);
  return { words: a.length, lost: pairs.filter((p) => p.h < 0).length, changed: pairs.filter((p) => p.r >= 0 && p.h >= 0 && a[p.r] !== b[p.h]).length };
}

// ---------- ¿Es real la diferencia? ----------
// Remuestreo por frases completas (los errores de una misma frase van juntos): Bisani y Ney 2004; Liu y Peng 2020.
const REPS = 1000;
function resample(n, stat) {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const v = [];
  for (let k = 0; k < REPS; k++) v.push(stat(Array.from({ length: n }, () => Math.floor(rnd() * n))));
  v.sort((x, y) => x - y);
  return [v[Math.floor(REPS * 0.025)], v[Math.floor(REPS * 0.975)]];
}
const sum = (idx, f) => idx.reduce((s, i) => s + f(i), 0);
// Mitad del intervalo del 95 % de la tasa de error.
export function margin(segs) {
  if (segs.length < 5) return null;
  const [lo, hi] = resample(segs.length, (x) => sum(x, (i) => segs[i].err) / Math.max(1, sum(x, (i) => segs[i].n)));
  return (hi - lo) / 2;
}
// Compara dos mediciones del mismo texto. diff < 0: `now` tiene menos errores. verdict: 'mejor', 'peor' o 'igual'.
export function compare(before, now) {
  if (!before || !now || before.length !== now.length || now.length < 5) return null;
  const all = now.map((_, i) => i);
  const f = (x) => sum(x, (i) => now[i].err - before[i].err) / Math.max(1, sum(x, (i) => now[i].n));
  const diff = f(all), [lo, hi] = resample(now.length, f);
  return { diff, lo, hi, verdict: hi < 0 ? 'mejor' : lo > 0 ? 'peor' : 'igual' };
}

// Palabras ya mostradas que cambian o desaparecen al pasar de `prev` a `next` (texto en vivo).
export function erased(prev, next) {
  let k = 0;
  while (k < prev.length && k < next.length && prev[k] === next[k]) k++;
  return prev.length - k;
}
