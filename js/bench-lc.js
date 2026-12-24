// Prueba de precisión dentro del programa de Windows 11 (prueba.html): mide Live Captions sobre el MISMO audio que
// nuestro motor y a la vez. El programa abre sus dos Live Captions (inglés y español); la página reproduce el audio
// por los altavoces (los que oye Live Captions) mientras se lo entrega al motor, y guarda cada lectura de las dos
// ventanas con su momento.
//   - Precisión: como en la prueba del programa de Windows, la instancia en inglés se puntúa sobre las frases en
//     inglés del texto correcto y la de español sobre las de español; la cifra global suma las dos. Es la mejor
//     cifra posible para «dos Live Captions a la vez» (en uso real habría además que elegir cuál mostrar).
//   - Velocidad: cada palabra de Live Captions se empareja con la misma palabra del modelo Kroko del mismo idioma, que
//     marca en qué momento del audio se dijo; el retraso es cuándo apareció en Live Captions menos ese momento. Es la
//     misma referencia de tiempo con la que se mide el texto en vivo de nuestro motor.
import { ui } from './i18n.js';
import { LcBridge } from './lc-bridge.js';
import { LcStream } from './lc-hybrid.js';
import { EN_WORDS, ES_WORDS, wordsIn } from './kroko.js';
import { wer, spellNumbers } from './bench-core.js';

const norm = (w) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ']/g, '');
const pctl = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };

// Idioma de un trozo de texto por sus palabras más frecuentes.
export function langOf(text, prev = 'en') {
  const ws = wordsIn(text);
  const en = ws.filter((w) => EN_WORDS.has(w)).length, es = ws.filter((w) => ES_WORDS.has(w)).length;
  if (en === es) return /[ñáéíóú¿¡]/i.test(text) ? 'es' : prev;
  return en > es ? 'en' : 'es';
}

// Texto correcto pegado por la persona -> segmentos { lang, text } (una línea o una oración por segmento).
// Una etiqueta al principio de línea («EN:», «ES:», «[EN]», «(ES)», «Inglés:», «Español:») fija el idioma.
const TAG = /^(?:\[(en|es)\]|\((en|es)\)|(en|es|ingl[eé]s|espa[nñ]ol)\s*:)\s*/i;
export function referenceSegments(text) {
  const out = [];
  let prev = 'en';
  for (const raw of (text || '').replace(/\r/g, '').split('\n')) {
    let line = raw.trim();
    if (!line) continue;
    let forced = null;
    const tag = line.match(TAG);
    if (tag) {
      const t = (tag[1] || tag[2] || tag[3]).toLowerCase();
      forced = t.startsWith('en') || t.startsWith('ing') ? 'en' : 'es';
      line = line.slice(tag[0].length).trim();
      if (!line) continue;
    }
    // Una línea larga sin etiqueta puede mezclar idiomas: se decide por oraciones.
    const parts = forced ? [line] : line.split(/(?<=[.?!])\s+(?=[¿¡A-ZÁÉÍÓÚÑ])/);
    for (const p of parts) {
      const lang = forced || langOf(p, prev);
      prev = lang;
      const last = out[out.length - 1];
      if (last && last.lang === lang) last.text += ' ' + p; else out.push({ lang, text: p });
    }
  }
  return out;
}

export class LcCapture {
  constructor() {
    this.bridge = new LcBridge();
    this.streams = { en: new LcStream({ keep: true }), es: new LcStream({ keep: true }) };
    this.status = '';
    this.bridge.onText = (lang, text, now, baseline) => { if (this.streams[lang]) this.streams[lang].update(text, baseline ? -Infinity : now); };
    this.bridge.onStatus = (state, detail) => { this.state = state; this.status = detail ? `${state}: ${detail}` : state; if (this.onStatus) this.onStatus(state, detail); };
  }

  // true dentro del programa de Windows 11 con Live Captions disponible.
  async available() { const info = await this.bridge.hello(); return !!(info && info.liveCaptions); }

  // Abre (si hace falta) las dos Live Captions y espera a que estén listas. Devuelve '' o el motivo del fallo.
  start(timeout = 60000) {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve(ui('Live Captions no estuvo lista a tiempo')), timeout);
      this.onStatus = (state, detail) => {
        if (state === 'ready') { clearTimeout(t); this.detail = detail; setTimeout(() => resolve(''), 1500); }
        else if (state === 'error') { clearTimeout(t); resolve(detail || ui('error desconocido')); }
      };
      // Ya abiertas en una medición anterior: el programa 0.1 no repite el aviso de «lista». Solo si siguen listas:
      // si se cerraron por estar sin usar (o fallaron), hay que esperar a que se abran de nuevo.
      if (this.state === 'ready') { clearTimeout(t); setTimeout(() => resolve(''), 500); }
      this.bridge.start();
    });
  }

  stop() { this.bridge.stop(); }

  // Nueva medición: solo cuentan las lecturas desde ahora.
  reset() { this.streams = { en: new LcStream({ keep: true }), es: new LcStream({ keep: true }) }; }

  // Resultado de Live Captions. start: momento en que empezó a sonar el audio (performance.now);
  // krokoWords: palabras de cada modelo Kroko con su momento en el audio; segments: texto correcto (o []).
  analyze({ start, krokoWords, segments }) {
    const out = { lang: {}, latency: null, wer: null, words: 0 };
    const lats = [];
    for (const lang of ['en', 'es']) {
      const words = this.streams[lang].all().filter((x) => x.t >= start);
      out.lang[lang] = { text: words.map((x) => x.w).join(' '), words: words.length };
      out.words += words.length;
      // Emparejamiento en orden: misma palabra del modelo Kroko del mismo idioma, dicha como mucho 8 s antes.
      const ref = (krokoWords[lang] || []).map((k) => ({ n: norm(k.w), t: k.t }));
      let j = 0;
      for (const x of words) {
        const n = norm(x.w);
        if (n.length < 2) continue;
        const at = (x.t - start) / 1000;
        while (j < ref.length && ref[j].t < at - 8) j++;
        for (let k = j; k < ref.length && ref[k].t <= at + 0.5; k++) {
          if (ref[k].n === n) { lats.push(at - ref[k].t); j = k + 1; break; }
        }
      }
    }
    out.latency = { p50: pctl(lats, 0.5), p90: pctl(lats, 0.9), n: lats.length };
    if (segments.length) {
      const by = {};
      for (const lang of ['en', 'es']) {
        const ref = segments.filter((s) => s.lang === lang).map((s) => s.text).join(' ');
        by[lang] = ref ? wer(ref, spellNumbers(out.lang[lang].text, lang)) : null;
      }
      // Un idioma sin texto correcto no tiene WER propio, pero lo que escribió su Live Captions son palabras de
      // más y cuentan como errores en el global (igual que cuentan cuando el idioma sí tiene texto correcto).
      const extra = (lang) => (by[lang] ? 0 : spellNumbers(out.lang[lang].text, lang).split(/\s+/).filter(Boolean).length);
      const dist = (by.en ? by.en.dist : 0) + (by.es ? by.es.dist : 0) + extra('en') + extra('es');
      const refWords = (by.en ? by.en.refWords : 0) + (by.es ? by.es.refWords : 0);
      out.wer = { global: { dist, refWords, rate: refWords ? dist / refWords : 0 }, en: by.en, es: by.es };
    }
    return out;
  }
}
