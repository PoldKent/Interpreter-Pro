// Simulación del modo de Windows 11 (js/lc-hybrid.js): dos Live Captions escriben el texto en vivo y nuestro motor
// la frase definitiva. Comprueba que cada palabra de Live Captions se asigna a la frase en la que se dijo, sin
// perder ni repetir palabras en los cambios de frase, y con qué frecuencia se muestra la instancia del idioma
// correcto.
//
// Uso: node bench/lc-hybrid/sim.mjs [estandar|exigente|todas] [--semilla N] [--propias]
//
// Modelo de Live Captions (medido con la sonda 0.2 en el equipo de la persona): cada palabra aparece 0,45-1,1 s
// después de decirse (mediana ~0,7 s), en ráfagas (lectura cada 40 ms del programa); a veces la última palabra se
// escribe mal y se corrige en la lectura siguiente; la ventana conserva solo las últimas 60 palabras. La instancia
// del otro idioma escribe algo parecido a lo que oye (aquí: las mismas palabras sin tildes, el 80 %), que es lo que
// la prueba exigente mostró («español contaminado por el inglés»). Esa parte es una aproximación: la proporción
// real de aciertos al elegir la instancia solo se sabrá con el programa en Windows.
//
// Detector de voz: el de la aplicación (cierra con 400 ms de silencio a partir de 1,5 s, corta a los 6 s).
// Nuestro motor: la frase definitiva llega 1,3 s después del cierre; su idioma en vivo, 1,3 s después de empezar.

import { REFERENCIA, REFERENCIA_EXIGENTE } from '../../js/bench-ref.js';
import { LcHybrid, LC_LATENCY_MS } from '../../js/lc-hybrid.js';

const args = process.argv.slice(2);
const seedArg = args.indexOf('--semilla');
// El número que sigue a --semilla no es el nombre de la prueba.
const which = args.find((a, i) => !a.startsWith('--') && (seedArg < 0 || i !== seedArg + 1)) || 'todas';
let seed = seedArg >= 0 ? Number(args[seedArg + 1]) : 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return u - 3; };
const fold = (w) => w.normalize('NFD').replace(/[̀-ͯ]/g, '');
// --propias: la instancia del otro idioma escribe palabras de SU idioma (sacadas al azar de las referencias, con
// su frecuencia natural): el caso más difícil para elegir la instancia sin la ayuda de nuestro motor.
const own = args.includes('--propias');
const vocab = { en: [], es: [] };
for (const r of [REFERENCIA, REFERENCIA_EXIGENTE]) for (const s of r.segments) vocab[s.lang].push(...s.text.toLowerCase().replace(/[^\p{L}\s']/gu, '').split(/\s+/).filter(Boolean));

function run(ref, name) {
  // Palabras dichas, con su momento (ms) e idioma, repartidas a lo largo de cada intervención.
  const spoken = [];
  for (const s of ref.segments) {
    const ws = s.text.split(/\s+/).filter(Boolean);
    ws.forEach((w, i) => spoken.push({ w, lang: s.lang, t: 1000 * (s.start + ((i + 0.5) / ws.length) * (s.end - s.start)) }));
  }
  // Lo que escribe cada instancia: su idioma tal cual; el otro, parecido y con huecos.
  const lc = { en: [], es: [] };
  for (const x of spoken) {
    for (const lang of ['en', 'es']) {
      if (x.lang !== lang && rnd() > 0.8) continue;
      const lat = Math.min(1100, Math.max(450, LC_LATENCY_MS + 130 * gauss()));
      const other = own ? vocab[lang][Math.floor(rnd() * vocab[lang].length)] : fold(x.w).toLowerCase();
      lc[lang].push({ w: x.lang === lang ? x.w : other, tt: x.t, lang: x.lang, inst: lang, at: x.t + lat, typo: rnd() < 0.2 });
    }
  }
  for (const lang of ['en', 'es']) lc[lang].sort((a, b) => a.at - b.at);

  // Frases del detector de voz: se unen las intervenciones separadas por menos de 400 ms; se corta a los 6 s.
  const phrases = [];
  let cur = null;
  for (const s of ref.segments) {
    const a = s.start * 1000, b = s.end * 1000;
    if (cur && a - cur.speechEnd < 400) cur.speechEnd = b;
    else { if (cur) phrases.push(cur); cur = { start: a, speechEnd: b }; }
  }
  phrases.push(cur);
  const vad = [];
  for (const p of phrases) {
    let a = p.start;
    while (p.speechEnd - a > 6000) { vad.push({ start: a, end: a + 6000, closeAt: a + 6000 }); a += 6000; }
    vad.push({ start: a, end: p.speechEnd + 400, closeAt: p.speechEnd + 400 });
  }
  vad.forEach((p, i) => { p.id = i + 1; });

  const h = new LcHybrid();
  h.reset(0);
  const shown = { en: 0, es: 0 }; // palabras ya entregadas por cada instancia
  const typoFixed = new Set();
  const snapshot = (lang, now) => {
    const out = [];
    for (let i = 0; i < shown[lang]; i++) {
      const x = lc[lang][i];
      out.push({ w: x.typo && !typoFixed.has(x) && i === shown[lang] - 1 ? x.w + 'x' : x.w, x });
      if (x.typo && i < shown[lang] - 1) typoFixed.add(x);
    }
    return out.slice(-60);
  };
  const tag = (lang, snap) => { h.streams[lang].words.forEach((w, i) => { w.src = snap[i].x; }); };

  const stats = { phrases: 0, extra: 0, missing: 0, truth: 0, dup: 0, liveTicks: 0, langOk: 0, langOkFirst: 0, langFirst: 0, shownWords: 0, shownOk: 0, liveWords: 0, liveOk: 0 };
  // --sin-tramos: como antes de la v1.3.4, sin los tramos por idioma de nuestro motor.
  const useParts = !args.includes('--sin-tramos');
  const finals = [];
  const end = Math.max(...vad.map((p) => p.closeAt)) + 4000;
  let vi = 0;
  for (let now = 0; now <= end; now += 40) {
    // Lectura del programa: el texto de cada ventana, si cambió.
    for (const lang of ['en', 'es']) {
      let n = shown[lang];
      while (n < lc[lang].length && lc[lang][n].at <= now) n++;
      if (n !== shown[lang] || n) {
        shown[lang] = n;
        const snap = snapshot(lang, now);
        h.feed(lang, snap.map((s) => s.w).join(' '), now);
        tag(lang, snap);
      }
    }
    // Idioma que ve nuestro motor en la frase en curso.
    const open = vad[vi];
    if (open && now >= open.start + 1300 && now < open.closeAt) {
      // Nuestro motor da el idioma del audio con ~1,3 s de retraso: ve lo dicho hasta hace 1,3 s, no hasta ahora.
      const heard = spoken.filter((x) => x.t <= now - 1300 && x.t >= open.start);
      const last = heard[heard.length - 1];
      if (last) h.hint = last.lang;
      // Tramos por idioma de nuestro motor (como DualStream.live): cambio de idioma visto con un error de ±150 ms.
      if (useParts && heard.length) {
        const parts = [{ lang: heard[0].lang, at: null }];
        for (let i = 1; i < heard.length; i++) if (heard[i].lang !== heard[i - 1].lang) parts.push({ lang: heard[i].lang, at: (heard[i].t + heard[i - 1].t) / 2 + 150 * gauss() });
        h.hintParts = parts.length > 1 ? parts : null;
      }
    }
    // Cierre de frase.
    while (vi < vad.length && now >= vad[vi].closeAt) {
      vad[vi].parts = !!h.hintParts;
      h.close(vad[vi].id, vad[vi].end);
      finals.push({ p: vad[vi], at: vad[vi].closeAt + 1300 });
      vi++;
    }
    // Versión final de nuestro motor: se puntúa lo que mostraba Live Captions para esa frase justo antes.
    while (finals.length && now >= finals[0].at) {
      const { p } = finals.shift();
      const prev = vad[p.id - 2];
      const lo = prev ? prev.end : -Infinity;
      const pend = h.pending(p.id);
      const truthAll = spoken.filter((x) => x.t > lo && x.t <= p.end);
      const lang = pend.lang;
      // Palabras que debían verse: las de la instancia mostrada (sin tramos) o, con tramos por idioma, las de la
      // instancia del idioma en que se dijo cada una.
      const inst = (useParts && p.parts ? [...lc.en, ...lc.es].filter((x) => x.inst === x.lang) : lc[lang]).filter((x) => x.tt > lo && x.tt <= p.end && x.at <= now);
      const got = new Set(pend.words.map((w) => w.src));
      // Palabras de la línea provisional que vienen de la instancia de su idioma.
      stats.shownWords += pend.words.length; stats.shownOk += pend.words.filter((w) => w.src.inst === w.src.lang).length;
      stats.phrases++;
      stats.truth += inst.length;
      stats.missing += inst.filter((x) => !got.has(x)).length;
      stats.extra += pend.words.filter((w) => !(w.src.tt > lo && w.src.tt <= p.end)).length;
      // La frase definitiva tiene todas las palabras dichas, también las del otro idioma si la frase los mezcla.
      const text = truthAll.map((x) => x.w).join(' ');
      h.done(p.id, text, truthAll.length ? truthAll[truthAll.length - 1].lang : lang);
      // Palabras de frases ya definitivas que aún se verían en vivo.
      const live = h.live();
      stats.dup += live.words.filter((w) => w.src.tt <= p.end).length;
    }
    // Instancia mostrada en vivo frente al idioma que se está hablando.
    const live = h.live();
    if (live.words.length) {
      stats.liveWords += live.words.length; stats.liveOk += live.words.filter((w) => w.src.inst === w.src.lang).length;
      const newest = live.words[live.words.length - 1].src;
      stats.liveTicks++;
      if (live.lang === newest.lang) stats.langOk++;
      // Primer segundo de cada frase (antes de que nuestro motor indique el idioma).
      if (open && now < open.start + 1300) { stats.langFirst++; if (live.lang === newest.lang) stats.langOkFirst++; }
    }
  }
  const pct = (a, b) => (b ? (100 * a / b).toFixed(1).replace('.', ',') + ' %' : '—');
  console.log(`\nPrueba ${name}: ${vad.length} frases del detector, ${spoken.length} palabras.`);
  console.log(`  Palabras de Live Captions asignadas a otra frase: ${stats.extra} de ${stats.truth} (${pct(stats.extra, stats.truth)})`);
  console.log(`  Palabras de Live Captions que faltaban en su frase al llegar la final: ${stats.missing} (${pct(stats.missing, stats.truth)})`);
  console.log(`  Palabras repetidas en vivo tras la frase final: ${stats.dup}`);
  console.log(`  Instancia del idioma correcto en vivo: ${pct(stats.langOk, stats.liveTicks)} del tiempo; en el primer 1,3 s de cada frase: ${pct(stats.langOkFirst, stats.langFirst)}`);
  console.log(`  Palabras mostradas con la instancia de su idioma: en vivo ${pct(stats.liveOk, stats.liveWords)}; en la línea provisional al llegar la final ${pct(stats.shownOk, stats.shownWords)}`);
  return stats;
}

const refs = { estandar: [REFERENCIA, 'estándar'], exigente: [REFERENCIA_EXIGENTE, 'exigente'] };
const list = which === 'todas' ? Object.values(refs) : [refs[which]];
let bad = 0;
for (const [ref, name] of list) {
  const s = run(ref, name);
  if (s.extra / s.truth > 0.05 || s.missing / s.truth > 0.05) bad++;
}
process.exit(bad ? 1 : 0);
