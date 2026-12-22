// Decisión «Kroko o Whisper» para la prueba de precisión, SIN efectos: reproduce chooseFinal y chooseParts de main.js,
// con variantes para medir. La limpieza y la comparación de textos son las mismas de la aplicación (phrase-text.js);
// si se cambia chooseFinal en main.js, hay que reflejarlo aquí. main.js es la fuente de verdad.
//
// Reproduce el perfil con tarjeta gráfica (v1.5.0): Whisper large-v3-turbo vuelve a transcribir cada frase y su
// versión es la final, salvo que no aporte nada válido (vacía, ruido, más corta en una conversación bilingüe o sin
// casi ninguna palabra en común con Kroko: traducción o texto sin sentido). Nada desactiva la corrección.
// makeChooser({ legacy: true }) reproduce la regla anterior (v1.4.x: Whisper solo si coincidía al menos en un 25 %
// con Kroko, y se dejaba de usar si dejaba de coincidir), para medir la diferencia.

import { labelFor, accentedEnglish } from './text-lang.js';
import { clean, wordsOf, similarity, spokenLength, textOf, DISJOINT, SHORTER } from './phrase-text.js';

const AGREE = 0.25; // regla anterior (legacy)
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
      const whLang = labelFor(w, wh.lang);
      if (langCheck && !mixed && !wh.split && base.lang && wh.lang && base.lang !== whLang) return base.lang === 'es' && accentedEnglish(p, w) ? wh : base;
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
