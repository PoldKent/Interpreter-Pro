// Modo de Windows 11 (programa instalable): las dos Live Captions de Windows (una en inglés y otra en español)
// escriben el texto en vivo, que aparece unos 0,7 s después de cada palabra, y nuestro motor (Kroko, y Whisper con
// tarjeta gráfica) escribe la frase definitiva, que sustituye a ese texto en cuanto llega.
//
// El programa de Windows lee el texto de cada ventana de Live Captions y lo envía tal cual, cada vez que cambia
// (ver windows/InterpreterPro). Live Captions no da la hora de cada palabra: aquí se anota cuándo apareció cada una
// y se resta su retraso típico para situarla en el audio. Así cada palabra se asigna a la frase del detector de voz
// en la que se dijo: el texto en vivo de la frase en curso son las palabras posteriores al final de la frase
// anterior, y las que llegan tarde de una frase ya cerrada completan su línea provisional hasta que llega la final.
//
// Este archivo no depende del navegador: las pruebas (bench/lc-hybrid/) lo usan con Node.js.

import { EN_WORDS, ES_WORDS, wordsIn } from './kroko.js';

// Retraso típico de Live Captions entre que se dice una palabra y que aparece en su ventana (sonda 0.2 en el
// equipo de la persona: mediana 0,66-0,75 s, p90 ~1 s).
export const LC_LATENCY_MS = 700;
// Sin cambios en Live Captions durante este tiempo mientras nuestro motor sí oye voz, se vuelve al texto en vivo
// propio (Live Captions no está oyendo el mismo audio, o se cerró).
export const LC_SILENT_MS = 5000;

const norm = (w) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ']/g, '');
const split = (text) => (text || '').replace(/\r/g, '').split(/\s+/).filter(Boolean);

// Quita del principio de `list` las palabras `words` (normalizadas), en orden, saltando los signos sueltos; se para
// en la primera que no coincide.
function cutRepeated(list, words) {
  let i = 0, j = 0, end = 0;
  while (i < list.length && j < words.length) {
    if (!list[i].n) { i++; continue; }
    if (list[i].n !== words[j]) break;
    i++; j++; end = i;
  }
  if (j > 0) while (end < list.length && !list[end].n) end++;
  return list.slice(end);
}

// Texto de una ventana de Live Captions convertido en palabras, cada una con el momento en que apareció.
// La ventana muestra el historial con lo más reciente al final (como lo lee LiveCaptions-Translator), revisa las
// últimas palabras mientras se habla y puede descartar texto antiguo por el principio.
export class LcStream {
  // keep: conserva las palabras que la ventana descarta por el principio (la prueba de precisión necesita el texto
  // completo; la aplicación, no).
  constructor({ keep = false } = {}) { this.words = []; this.lastChange = -Infinity; this.keep = keep; this.archive = []; }

  // Todas las palabras desde el principio (con keep).
  all() { return this.archive.concat(this.words); }

  update(text, now) {
    const next = split(text);
    const prev = this.words;
    if (next.length === 0) { if (prev.length) { this.words = []; this.lastChange = now; } return; }
    const n = next.map(norm);
    const off = prev.length ? anchor(prev, n) : 0;
    const words = [];
    if (off < 0) {
      // Sin coincidencia con el texto anterior. Si la ventana se vació y empezó de nuevo (mucho más corta), todo es
      // nuevo; si no, se revisó el principio de un texto corto: cada posición conserva su momento.
      const reset = next.length < prev.length / 2;
      if (this.keep && reset) this.archive.push(...prev);
      for (let i = 0; i < next.length; i++) words.push({ w: next[i], n: n[i], t: !reset && i < prev.length ? prev[i].t : now });
    } else {
      if (this.keep && off > 0) this.archive.push(...prev.slice(0, off));
      // Las palabras revisadas conservan el momento en que apareció su posición: son el mismo trozo de audio.
      for (let i = 0; i < next.length; i++) {
        const j = off + i;
        words.push({ w: next[i], n: n[i], t: j < prev.length ? prev[j].t : now });
      }
    }
    if (words.length !== prev.length || words.some((x, i) => x.w !== prev[i].w)) this.lastChange = now;
    this.words = words;
  }

  // Palabras que se dijeron (momento de aparición menos el retraso) en (from, to], en milisegundos.
  between(from, to, lat) {
    return this.words.filter((x) => x.t - lat > from && x.t - lat <= to);
  }
}

// Posición del texto anterior donde empieza el nuevo (lo que Live Captions descartó por el principio), o -1.
function anchor(prev, n) {
  const k = Math.min(4, n.length);
  for (let o = 0; o < prev.length; o++) {
    const m = Math.min(k, prev.length - o);
    if (m < Math.min(k, 2) && o > 0) break;
    let ok = true;
    for (let i = 0; i < m; i++) if (prev[o + i].n !== n[i]) { ok = false; break; }
    if (ok) return o;
  }
  return -1;
}

// Proporción de palabras frecuentes del idioma de cada instancia: la que oye su propio idioma escribe frases
// naturales; la otra intenta escribir el audio en un idioma que no es (texto con menos palabras comunes).
function fluency(words, lang) {
  const ws = wordsIn(words.map((x) => x.w).join(' '));
  if (!ws.length) return 0;
  const set = lang === 'en' ? EN_WORDS : ES_WORDS;
  return ws.filter((w) => set.has(w)).length / ws.length;
}

export class LcHybrid {
  constructor({ latency = LC_LATENCY_MS } = {}) {
    this.lat = latency;
    this.streams = { en: new LcStream(), es: new LcStream() };
    this.closed = [];      // frases cerradas a la espera de su versión final: { id, from, to, lang }
    this.liveFrom = -Infinity; // las palabras dichas después de este momento son de la frase en curso
    this.prevLang = null;  // idioma de la última frase definitiva
    this.hint = null;      // idioma que nuestro motor ve en la frase en curso (llega ~1,3 s tarde, pero es fiable)
    // Tramos por idioma que nuestro motor ve en la frase en curso: [{ lang, at }], at = momento (reloj de la página)
    // en que empieza el tramo (null en el primero). Con un cambio de turno sin pausa, cada tramo se muestra con la
    // instancia de su idioma; antes toda la frase iba con la del último idioma y la parte anterior salía como texto
    // sin sentido (la instancia española escribiendo inglés).
    this.hintParts = null;
    this.trim = null;      // { lang, words }: primeras palabras en vivo (normalizadas) que ya están en la frase final anterior
  }

  // baseline: texto que la ventana ya mostraba al empezar la sesión (el programa lo envía primero); sus palabras
  // son anteriores a la sesión y nunca se muestran.
  feed(lang, text, now, baseline = false) { if (this.streams[lang]) this.streams[lang].update(text, baseline ? -Infinity : now); }

  get lastChange() { return Math.max(this.streams.en.lastChange, this.streams.es.lastChange); }

  // Elige qué instancia mostrar para un tramo de audio.
  // Con el idioma de nuestro motor (fiable, pero llega ~1,3 s después de empezar la frase) se usa ese. Antes, se
  // compara lo natural que suena cada instancia; el idioma de la frase anterior solo decide en caso de empate,
  // porque en una consulta con intérprete cada frase suele ir en el idioma contrario al de la anterior.
  pick(en, es, hint) {
    if (hint) return hint;
    if (!en.length && !es.length) return this.prevLang || 'en';
    if (!es.length) return 'en';
    if (!en.length) return 'es';
    const score = fluency(en, 'en') - fluency(es, 'es');
    if (Math.abs(score) < 0.05) return this.prevLang || (en.length >= es.length ? 'en' : 'es');
    return score > 0 ? 'en' : 'es';
  }

  span(from, to, hint, trim = null, parts = null) {
    let en = this.streams.en.between(from, to, this.lat), es = this.streams.es.between(from, to, this.lat);
    if (trim && trim.lang === 'en') en = cutRepeated(en, trim.words);
    if (trim && trim.lang === 'es') es = cutRepeated(es, trim.words);
    // Tramos por idioma dentro del intervalo: cada uno con su instancia.
    const cuts = parts ? parts.filter((p, i) => i > 0 && p.at > from && p.at < to) : [];
    if (cuts.length) {
      const segs = [{ lang: parts[0].lang, at: from }];
      for (const p of parts.slice(1)) if (p.at > from && p.at < to) segs.push({ lang: p.lang, at: p.at }); else if (p.at <= from) segs[0].lang = p.lang;
      const words = [];
      segs.forEach((g, i) => {
        const hi = i + 1 < segs.length ? segs[i + 1].at : Infinity;
        const src = g.lang === 'en' ? en : es;
        words.push(...src.filter((x) => x.t - this.lat > g.at && x.t - this.lat <= hi));
      });
      const lang = segs[segs.length - 1].lang;
      return { lang, text: words.map((x) => x.w).join(' '), words };
    }
    const lang = this.pick(en, es, hint);
    const words = lang === 'en' ? en : es;
    return { lang, text: words.map((x) => x.w).join(' '), words };
  }

  // Texto en vivo de la frase en curso.
  live() { return this.span(this.liveFrom, Infinity, this.hint, this.trim, this.hintParts); }

  // El detector de voz cerró una frase; `end` = momento (reloj de la página) del final de su audio.
  close(id, end) {
    const from = this.liveFrom;
    const to = Math.max(end, from);
    const trim = this.trim;
    const parts = this.hintParts;
    const { lang } = this.span(from, to, this.hint, trim, parts);
    this.closed.push({ id, from, to, lang, trim, parts });
    this.liveFrom = to;
    this.hint = null; this.trim = null; this.hintParts = null;
  }

  // Texto de Live Captions de una frase cerrada que aún espera su versión final (crece con las palabras que llegan
  // tarde). null si la frase ya no está a la espera.
  pending(id) {
    const p = this.closed.find((x) => x.id === id);
    if (!p) return null;
    return this.span(p.from, p.to, p.lang, p.trim, p.parts);
  }

  // Llegó la versión final de una frase: su texto de Live Captions ya no se usa. Si las primeras palabras en vivo
  // repiten el final de esa frase (Live Captions las escribió más tarde de lo habitual), se pasan a ella.
  done(id, text, lang) {
    const i = this.closed.findIndex((x) => x.id === id);
    if (i < 0) return;
    const p = this.closed[i];
    this.closed.splice(i, 1);
    if (text && lang) this.prevLang = lang;
    if (!text || this.closed.length) return;
    const tail = split(text).map(norm).filter(Boolean).slice(-3);
    const l = lang || p.lang;
    // Los signos sueltos («-», «…») no cuentan como palabras al comparar.
    const head = this.streams[l].between(this.liveFrom, Infinity, this.lat).filter((x) => x.n).slice(0, 3);
    for (let k = Math.min(tail.length, head.length); k >= 1; k--) {
      const same = head.slice(0, k).every((x, j) => x.n === tail[tail.length - k + j]);
      // Se guardan las palabras, no cuántas son: si Live Captions revisa o desplaza su texto, se quitan solo
      // mientras sigan siendo las mismas.
      if (same) { this.trim = { lang: l, words: head.slice(0, k).map((x) => x.n) }; return; }
    }
  }

  ids() { return this.closed.map((x) => x.id); }

  // Nueva sesión que empieza en `now`: solo cuenta lo que se diga desde entonces.
  reset(now = -Infinity) {
    this.streams = { en: new LcStream(), es: new LcStream() };
    this.closed = []; this.liveFrom = now - this.lat; this.prevLang = null; this.hint = null; this.trim = null; this.hintParts = null;
  }
}
