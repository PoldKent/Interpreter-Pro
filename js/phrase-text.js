// Comparación y limpieza del texto de una frase, sin estado: la comparten la aplicación (js/main.js) y la prueba de
// precisión (js/bench-choose.js), de modo que las dos deciden siempre con las mismas reglas.

export const HALLUCINATIONS = [
  'gracias por ver el video', 'gracias por ver', 'subtitulos realizados por la comunidad de amaraorg',
  'subtitulado por la comunidad de amaraorg', 'suscribete', 'thanks for watching', 'thank you for watching',
  'please subscribe', 'you', 'musica', 'music', 'aplausos', 'applause',
];
export const norm = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

export function clean(text) {
  // Quita anotaciones tipo [Música] o (risas) y frases que Whisper inventa en silencio.
  let t = (text || '').replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪+/g, ' ').replace(/\s+/g, ' ').trim();
  // Sin ninguna letra (solo ".", ",", "...") no es una frase.
  if (!/[A-Za-zÀ-ÿ]/.test(t)) return '';
  if (HALLUCINATIONS.includes(norm(t))) return '';
  // Si casi todo son las mismas palabras repetidas, es un bucle del modelo, no voz real.
  const words = t.toLowerCase().split(/[\s\-–—.,]+/).filter(Boolean);
  if (words.length >= 5 && new Set(words).size / words.length < 0.3) return '';
  // Tartamudeo inventado ("E-e-e-e-e-e", "aaaaah"): casi todo son una o dos letras repetidas.
  const letters = t.toLowerCase().replace(/[^a-zà-ÿ]/g, '');
  if (letters.length >= 5 && new Set(letters).size <= 2) return '';
  return collapseRepeats(t);
}

// Recorta repeticiones seguidas de una palabra o frase corta: "no no no no no no" -> "no no".
export function collapseRepeats(t) {
  const w = t.split(' ');
  for (let n = 1; n <= 4; n++) {
    const out = [];
    for (let i = 0; i < w.length; i++) {
      out.push(w[i]);
      const k = out.length;
      if (k >= n * 3) {
        const a = out.slice(k - n).join(' ').toLowerCase();
        const b = out.slice(k - 2 * n, k - n).join(' ').toLowerCase();
        const c = out.slice(k - 3 * n, k - 2 * n).join(' ').toLowerCase();
        if (a === b && b === c) out.splice(k - n, n);
      }
    }
    w.splice(0, w.length, ...out);
  }
  return w.join(' ');
}

// Cifras dichas con palabras, para comparar: Kroko escribe «three zero five» y Whisper «305». Sin esto, un teléfono bien
// escrito por las dos versiones parecía no tener nada en común y se descartaba la de Whisper.
const DIGIT = 'zero one two three four five six seven eight nine'.split(' ');
const SPOKEN = new Map([...DIGIT.map((x, i) => [x, String(i)]), ['oh', '0'],
  ...'cero uno dos tres cuatro cinco seis siete ocho nueve'.split(' ').map((x, i) => [x, String(i)]),
  ...'ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').map((x, i) => [x, String(10 + i)]),
  ...'diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve'.split(' ').map((x, i) => [x, String(10 + i)])]);
const digitWords = (t) => norm(t).split(' ').map((w) => SPOKEN.get(w) || w).join(' ').replace(/\d/g, (d) => ` ${DIGIT[d]} `).replace(/\s+/g, ' ').trim();
// Palabras de una frase sin acentos ni signos, para comparar dos versiones.
export function wordsOf(t) { return norm(t || '').split(' ').filter((w) => w.length > 1); }
// Parecido entre dos versiones de una frase (coeficiente de Dice sobre las palabras): 1 = mismas palabras.
// Medido con llamadas reales: dos transcripciones correctas de la misma frase dan una mediana de 0,85; una
// traducción al inglés de una frase en español da 0 en la mayoría de los casos.
export function similarity(a, b) {
  const A = new Set(wordsOf(digitWords(a))), B = new Set(wordsOf(digitWords(b)));
  if (!A.size || !B.size) return null;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return (2 * common) / (A.size + B.size);
}
// Por debajo de esta coincidencia de palabras (coeficiente de Dice), la versión de Whisper es otra frase: una
// traducción o texto sin sentido. Medido con las llamadas reales (bench/streaming/final-whisper.mjs).
export const DISJOINT = 0.1;
// En una conversación con inglés y español (intérprete), Whisper con menos del 90 % de las palabras de Kroko
// (frases de 4 palabras o más) no sustituye a Kroko.
export const SHORTER = 0.9;
// Palabras de una versión para comparar longitudes: sin repeticiones seguidas («the top the top») y cada cifra como
// una palabra hablada (Whisper escribe «MT1501» donde Kroko escribe «MT fifteen oh one», y «305-555-0198» donde Kroko escribe diez palabras).
export function spokenLength(t) {
  let n = 0, prev = '';
  for (const x of norm(t || '').split(' ')) {
    if (!x || x === prev) continue;
    prev = x;
    const digits = (x.match(/[0-9]/g) || []).length;
    n += digits ? digits + (/[a-z]/.test(x) ? 1 : 0) : x.length > 1 ? 1 : 0;
  }
  return n;
}
export const textOf = (r) => (r.parts && r.parts.length > 1 ? r.parts.map((p) => p.text).join(' ') : r.text) || '';
