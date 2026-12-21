// Decisión «Kroko o Whisper» para la prueba de precisión, copia fiel y SIN efectos de la lógica de main.js
// (chooseFinal y sus ayudantes). Se mantiene aparte a propósito: la página web en producción (main.js) no debe
// depender de este archivo ni al revés, para no arriesgar la app en vivo. Si se cambia chooseFinal en main.js,
// hay que reflejarlo aquí. main.js es la fuente de verdad.
//
// Reproduce el perfil con tarjeta gráfica (v1.5.0): Whisper large-v3-turbo vuelve a transcribir cada frase y su
// versión es la final, salvo que no aporte nada válido (vacía, ruido, más corta en una conversación bilingüe o sin
// casi ninguna palabra en común con Kroko: traducción o texto sin sentido). Nada desactiva la corrección.
// makeChooser({ legacy: true }) reproduce la regla anterior (v1.4.x: Whisper solo si coincidía al menos en un 25 %
// con Kroko, y se dejaba de usar si dejaba de coincidir), para medir la diferencia.

const HALLUCINATIONS = [
  'gracias por ver el video', 'gracias por ver', 'subtitulos realizados por la comunidad de amaraorg',
  'subtitulado por la comunidad de amaraorg', 'suscribete', 'thanks for watching', 'thank you for watching',
  'please subscribe', 'you', 'musica', 'music', 'aplausos', 'applause',
];
const norm = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

function collapseRepeats(t) {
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

function clean(text) {
  let t = (text || '').replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/[A-Za-zÀ-ÿ]/.test(t)) return '';
  if (HALLUCINATIONS.includes(norm(t))) return '';
  const words = t.toLowerCase().split(/[\s\-–—.,]+/).filter(Boolean);
  if (words.length >= 5 && new Set(words).size / words.length < 0.3) return '';
  const letters = t.toLowerCase().replace(/[^a-zà-ÿ]/g, '');
  if (letters.length >= 5 && new Set(letters).size <= 2) return '';
  return collapseRepeats(t);
}

function wordsOf(t) { return norm(t || '').split(' ').filter((w) => w.length > 1); }
function similarity(a, b) {
  const A = new Set(wordsOf(a)), B = new Set(wordsOf(b));
  if (!A.size || !B.size) return null;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return (2 * common) / (A.size + B.size);
}
function spokenLength(t) {
  let n = 0, prev = '';
  for (const x of norm(t || '').split(' ')) {
    if (!x || x === prev) continue;
    prev = x;
    const digits = (x.match(/[0-9]/g) || []).length;
    n += digits ? Math.min(4, digits) + (/[a-z]/.test(x) ? 1 : 0) : x.length > 1 ? 1 : 0;
  }
  return n;
}
const textOf = (r) => (r.parts && r.parts.length > 1 ? r.parts.map((p) => p.text).join(' ') : r.text) || '';

const AGREE = 0.25; // regla anterior (legacy)
const DISJOINT = 0.1; // = DISJOINT en main.js
const SHORTER = 0.9;
const RETRY_SECS = 180;

export function makeChooser({ legacy = false, disjoint = DISJOINT, distrust = true, minP = 3, minW = 1, langCheck = true } = {}) {
  const recentLangs = [];
  const agreement = [];
  let whisperTrusted = true;
  let offAt = null, retried = false, offCount = 0;
  const bilingual = () => recentLangs.filter((l) => l === 'en').length >= 3 && recentLangs.filter((l) => l === 'es').length >= 3;

  function note(parts) {
    for (const x of parts) recentLangs.push(x.lang);
    recentLangs.splice(0, Math.max(0, recentLangs.length - 10));
  }

  function choose(base, wh, count = true, at = null) {
    const mixed = !!(base.parts && new Set(base.parts.map((x) => x.lang)).size > 1);
    const p = clean(textOf(base)), w = clean(textOf(wh));
    if (!legacy) {
      if (!w) return base;
      if (!p) return wordsOf(w).length >= 3 ? wh : base;
      if ((bilingual() || mixed) && wordsOf(p).length >= 4 && spokenLength(w) < SHORTER * spokenLength(p)) return base;
      if (langCheck && !mixed && !wh.split && base.lang && wh.lang && base.lang !== wh.lang) return base;
      if (wordsOf(p).length >= minP && wordsOf(w).length >= minW && similarity(p, w) < disjoint) return base;
      return wh;
    }
    if (!whisperTrusted && !retried && offAt != null && at != null && at - offAt >= RETRY_SECS) {
      retried = true; agreement.length = 0; whisperTrusted = true;
    }
    if (!w) return base;
    if (!p) return whisperTrusted && wordsOf(w).length >= 3 ? wh : base;
    if ((bilingual() || mixed) && wordsOf(p).length >= 4 && spokenLength(w) < SHORTER * spokenLength(p)) return base;
    const sim = similarity(p, w);
    const pw = wordsOf(p), ww = new Set(wordsOf(w));
    const contained = pw.length <= 2 && pw.every((x) => ww.has(x));
    if (count && !mixed && wordsOf(p).length >= 3 && wordsOf(w).length >= 3) {
      agreement.push(sim >= AGREE);
      if (agreement.length > 10) agreement.shift();
      const bad = agreement.filter((x) => !x).length;
      if (distrust && whisperTrusted && agreement.length >= 6 && bad / agreement.length >= 0.6) {
        whisperTrusted = false; offAt = at; offCount++;
      }
    }
    return whisperTrusted && (sim >= AGREE || contained) ? wh : base;
  }

  // Corrección por tramos de una frase con dos idiomas (chooseParts en main.js).
  function chooseParts(base, wh) {
    const kp = base.parts || [];
    if (wh.failed || wh.skipped || !wh.parts || wh.parts.length !== kp.length) return base;
    let changed = false;
    const parts = kp.map((k, i) => {
      const w = { text: wh.parts[i].text, lang: k.lang };
      if (wordsOf(k.text).length >= 4 && spokenLength(w.text) < SHORTER * spokenLength(k.text)) return k;
      if (choose({ text: k.text, lang: k.lang }, w, false) === w) { changed = true; return w; }
      return k;
    });
    if (!changed) return base;
    return { ...base, text: parts.map((x) => x.text).join(' '), lang: parts[0].lang, parts };
  }
  const pick = (base, wh, count = true, at = null) => (wh && wh.split ? chooseParts(base, wh) : choose(base, wh, count, at));

  // offs: veces que la regla anterior dejó de usar Whisper (siempre 0 con la regla nueva).
  return { choose: pick, note, get trusted() { return whisperTrusted; }, get offs() { return offCount; }, get offAt() { return offAt; } };
}
