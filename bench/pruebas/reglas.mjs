// Reglas de la página de pruebas, sin navegador ni modelos: puntuación, reparto de hilos, veredictos, historial y que las
// copias de la prueba no se separen de la aplicación. Uso: node bench/pruebas/reglas.mjs
import fs from 'node:fs';
import { decide, threadOptions, realLevel, correctorLevel } from '../../js/bench-perf.js';
import { TinyCorrector, correctTurn } from '../../js/tinyasr.js';
import { analyze, stallText, verdict } from '../../js/bench-stalls.js';
import { krokoThreads, saveKrokoThreads } from '../../js/kroko-models.js';
import { MT_SENTENCES, keeps, usesTu } from '../../js/mt-bench-data.js';
import { detail, missingWords, compare, erased, align } from '../../js/bench-score.js';
import { wer, spellNumbers } from '../../js/bench-core.js';
import { APP_LATE_S } from '../../js/bench-live.js';
import { lastRun, saveRun, packSegs, changes } from '../../js/bench-history.js';
import { REFERENCIA, REFERENCIA_EXIGENTE } from '../../js/bench-ref.js';
import { TRADUCCION, callScore } from '../../js/bench-ref-tr.js';
import { chrf } from '../../js/mt-bench.js';

let fails = 0;
const check = (ok, msg) => { console.log(`${ok ? 'BIEN ' : 'FALLO'} ${msg}`); if (!ok) fails++; };

{ // Corrector de turnos sin tarjeta gráfica, con un motor falso
  check(correctTurn('see doctor el dolor empezo hace seis semanas', 'Sí, doctora, el dolor empezó hace seis semanas', 'es', ['see doctor el dolor', 'empezo hace seis semanas']).join('|') === 'Sí, doctora, el dolor|empezó hace seis semanas', 'el corrector reparte el texto nuevo entre las mismas líneas');
  check(correctTurn('el dolor empezó hace seis semanas', '', 'es', ['x']) === null && correctTurn('el dolor empezó hace seis semanas', 'gracias por ver el vídeo', 'es', ['x']) === null, 'un texto vacío o que no se parece se rechaza');
  const c = new TinyCorrector(), sent = [], shown = [];
  c.worker = { postMessage: (m) => sent.push(m), terminate() {} };
  const lines = { 0: 'uno dos tres cuatro', 1: 'one two three four', 2: 'cinco seis siete', 3: 'five six seven', 4: 'ocho nueve diez', 5: 'eight nine ten' };
  c.begin({ speaking: () => false, linesOf: (items) => items.map((x) => ({ seg: x.seg, text: lines[x.seg] })), apply: (l, t) => shown.push(t.join('|')) });
  for (let i = 0; i < 6; i++) {
    c.hear(i, new Float32Array(32000), i * 2);
    c.final({ segment: i, text: lines[i], lang: i % 2 ? 'en' : 'es', parts: [{ text: lines[i], lang: i % 2 ? 'en' : 'es' }] });
  }
  check(sent.length === 1 && c.stats.turns === 5 && c.stats.dropped === 2, `con el motor ocupado solo esperan los dos turnos más recientes (${c.stats.turns}, ${c.stats.dropped})`);
  c.result({ type: 'text', id: sent[0].id, text: 'Uno, dos, tres, cuatro.', ms: 400, memory: 1e8 });
  c.result({ type: 'error', id: sent[1].id, message: 'fallo' });
  c.result({ type: 'text', id: 'otro', text: 'x', ms: 1, memory: 1 });
  check(shown[0] === 'Uno, dos, tres, cuatro.' && c.stats.applied === 1 && c.stats.failed === 1 && sent.length === 3, 'aplica la respuesta, sigue tras un fallo y no hace caso de una respuesta ajena');
  const end = c.finish(5000);
  c.result({ type: 'text', id: sent[2].id, text: 'Ocho, nueve, diez.', ms: 300, memory: 1e8 });
  await end; c.close();
  check(!c.busy && c.stats.ms === 700, 'al terminar espera al último turno');
  const run = (o = {}, fix = {}) => ({ skipped: { total: 0 }, videoLost: 0, seconds: 90, rtf: { max: 0.5 }, maxLag: 1, ...o, fix: { applied: 8, turns: 9, dropped: 0, load: 0.4, delay: { p90: 6 }, ...fix } });
  const lv = (...a) => correctorLevel(run(...a), run());
  check(lv() === 'bien' && lv({}, { dropped: 1 }) === 'justo' && lv({ rtf: { max: 0.9 } }) === 'justo' && lv({ skipped: { total: 5 } }) === 'mal' && lv({}, { load: 0.95 }) === 'mal' && lv({ videoLost: 0.3 }) === 'mal' && lv({}, { applied: 0 }) === 'mal', 'veredicto: ¿cabe el corrector?');
  check(correctorLevel(run({ skipped: { total: 5 } }), run({ skipped: { total: 5 } })) === 'bien', 'lo que ya se saltaba sin el corrector no cuenta en su contra');
  // Solo la página de pruebas usa el corrector.
  check(!/tinyasr/i.test(fs.readFileSync(new URL('../../js/main.js', import.meta.url), 'utf8')), 'la aplicación no usa el corrector a prueba');
}
{
  const row = (load, p90, o = {}) => ({ threads: { en: 1, es: 1 }, rtf: { max: load }, live: { p90 }, maxLag: 1, skipped: 0, ...o });
  const cur = (load) => row(load, 1.8, { current: true });
  check(decide([cur(0.4), row(0.3, 1.7), cur(0.41)]).best, 'una mejora clara se recomienda');
  check(!decide([cur(0.4), row(0.38, 1.7), cur(0.4)]).best, 'una mejora del 5 % no se recomienda');
  check(!decide([cur(0.4), row(0.33, 1.7), cur(0.55)]).best, 'no se recomienda si el equipo varía más que la mejora');
  check(!decide([cur(0.4), row(0.2, 2.5), cur(0.4)]).best, 'no se recomienda si el texto sale más tarde');
  check(!decide([cur(0.4), row(0.2, 1.5, { incomplete: true }), cur(0.4)]).best, 'no se recomienda una medición incompleta');
  check(decide([cur(0.95), row(0.93, 1.7, { skipped: 1 }), cur(0.95)].map((r) => (r.current ? { ...r, skipped: 8 } : r))).best, 'se recomienda el que se salta menos audio aunque la carga sea igual');
  check(!decide([cur(0.9), row(0.5, 1.7, { skipped: 6 }), cur(0.9)]).best, 'no se recomienda uno que se salta más audio');
  check(threadOptions({ en: 1, es: 2 }, 4, true).length === 3 && !threadOptions({ en: 1, es: 1 }, 4, false).length, 'repartos con 4 procesadores, y ninguno sin aislamiento de origen');
  const store = new Map();
  const g = { crossOriginIsolated: true, navigator: { hardwareConcurrency: 4 }, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  check(krokoThreads('es', g) === 1 && krokoThreads('en', g) === 1, 'hilos automáticos sin ajuste guardado');
  saveKrokoThreads({ en: 2, es: 3 }, g);
  check(krokoThreads('es', g) === 3 && krokoThreads('en', g) === 2, 'el ajuste guardado se usa');
  g.navigator.hardwareConcurrency = 8;
  check(krokoThreads('es', g) === 2, 'el ajuste no vale si cambian los procesadores');
  check(MT_SENTENCES.every((s) => (s.keep || []).every((k) => keeps(s.ref, k)) && !(s.lang === 'en' && usesTu(s.ref))), 'las referencias conservan sus datos y tratan de usted');
  check(verdict(0.47) === 'va sobrado' && /^da abasto casi siempre/.test(verdict(0.47, 7.06)) && /^va justo/.test(verdict(0.57, 2)) && /^al límite/.test(verdict(0.9, 7)), 'un equipo que se atrasa 7 s en una prueba no «va sobrado»');
  {
    const blocks = [];
    for (let i = 1; i <= 300; i++) for (const lang of ['en', 'es']) { const bad = i >= 200 && i < 204; blocks.push({ t: i * 1.28, lang, ms: bad ? 1500 : 500, lag: bad ? 7 : 2 }); }
    const a = analyze(blocks, [{ t: 257, cpu: 'critical', hidden: false, froze: 30 }]), text = stallText(a);
    check(a.stalls.length === 1 && /minuto 4:1\d, \d s: hasta 7,0 s de atraso; .* 3,0 veces lo normal .*procesador del equipo al límite/.test(text), `el informe dice cuándo y cómo se atrasó: ${text.split('\n').pop().trim()}`);
    check(/Sin atrasos/.test(stallText(analyze(blocks.slice(0, 100)))), 'sin atrasos lo dice');
  }
  check(!keeps('Llámenos al 305-555-0199', '305-555-0198') && !keeps('Tome 24 al día', '2'), 'un dato cambiado cuenta como perdido');
}
{
  const segs = REFERENCIA.segments, same = segs.map((s) => ({ lang: s.lang, text: s.text }));
  check(detail(segs, same).rate === 0 && detail(segs, same).criticalOk === detail(segs, same).critical, 'el texto correcto da 0 errores y conserva todas las cifras');
  const bad = same.map((l, i) => (i === 4 ? { ...l, text: l.text.replace('siete', 'seis').replace('casi no', 'casi') } : i === 6 ? { ...l, text: l.text.split(' ').slice(0, -4).join(' ') } : l));
  const d = detail(segs, bad);
  check(d.changed === 1 && d.lost === 5 && d.extra === 0 && d.critical - d.criticalOk === 2 && d.missed.includes('siete → seis') && d.missed.includes('no (falta)'), `separa cambiadas y perdidas, y avisa de la cifra y la negación: ${d.missed.join('; ')}`);
  const text = (a) => a.map((s) => spellNumbers(s.text, s.lang)).join(' ');
  check(wer(text(segs), text(bad)).dist === d.lost + d.changed + d.extra, 'el recuento coincide con la tasa de error de palabra');
  check(align(['a', 'b'], []).length === 2 && missingWords(same, bad).lost === 5 && missingWords([], []).lost === 0, 'palabras que faltan respecto a la calma');
  check(erased(['no', 'me', 'duela'], ['no', 'me', 'duele', 'nada']) === 1 && erased(['hola'], ['hola', 'doctor']) === 0, 'palabras en vivo que cambian');
  const flat = (err) => Array.from({ length: 30 }, (_, i) => ({ err: err(i), n: 12 }));
  check(compare(flat(() => 2), flat(() => 1)).verdict === 'mejor' && compare(flat(() => 1), flat(() => 2)).verdict === 'peor', 'una mejora en todas las frases es una mejora');
  check(compare(flat((i) => (i % 2) * 2), flat((i) => ((i + 1) % 2) * 2)).verdict === 'igual', 'errores que solo cambian de sitio no son una mejora');
}
{
  const seen = { rtf: { max: 0.5 }, maxLag: 1, skipped: { total: 0 }, seconds: 90 };
  check(realLevel(seen) === 'bien' && realLevel({ ...seen, rtf: { max: 0.9 } }) === 'justo' && realLevel({ ...seen, skipped: { total: 63 }, seconds: 652 }) === 'mal', 'la llamada real que perdió 63 s sale como «mal»');
  check(realLevel({ ...seen, videoLost: 0.22 }) === 'justo', 'subtítulos bien pero el vídeo a tirones: va justo');
  const g = { localStorage: { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = v; } } };
  const run = (err, live, skipped) => ({ date: '2026-12-23', version: '1', calm: { segs: packSegs(Array.from({ length: 12 }, () => ({ err, n: 20 }))), live, load: 0.5 }, real: { skipped, load: 0.9 } });
  saveRun('estandar', run(2, 1.3, 20), g);
  const list = changes(lastRun('estandar', g), run(1, 1.35, 2));
  check(list[0].verdict === 'mejor' && list[1].verdict === 'igual' && list[2].verdict === 'mejor', `compara con la vez anterior: ${list.map((c) => c.text).join(' · ')}`);
  saveRun('estandar', { ...run(1, 1, 1), real: null }, g);
  check(lastRun('estandar', g).real.skipped === 20, 'una parte que no se mide conserva la medición anterior');
}
{
  const main = fs.readFileSync(new URL('../../js/main.js', import.meta.url), 'utf8');
  check(Number((main.match(/const LATE_S = ([\d.]+)/) || [])[1]) === APP_LATE_S, 'la prueba salta lo atrasado con el mismo límite que la aplicación');
  for (const [k, ref] of [['estandar', REFERENCIA], ['exigente', REFERENCIA_EXIGENTE]]) {
    const own = ref.segments.map((s, i) => ({ lang: s.lang, text: TRADUCCION[k][i] }));
    check(TRADUCCION[k].length === ref.segments.length && callScore(k, ref.segments, own, chrf) > 99.9 && callScore(k, ref.segments, own.slice(0, -4), chrf) < 97, `traducción de referencia completa (${k})`);
    check(ref.segments.every((s, i) => s.lang === 'es' || /estás|tú|tienes|\bte\b/i.test(TRADUCCION[k][i]) === /Dad/.test(s.text)), `la referencia (${k}) trata de usted, salvo la hija a su padre`);
  }
}
console.log(fails ? `${fails} fallos` : 'Todo bien');
process.exit(fails ? 1 : 0);
