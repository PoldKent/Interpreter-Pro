// Parte «Rendimiento» de la página de pruebas (prueba.html): busca el reparto de hilos con el que ESTE equipo va más
// desahogado y mide cuánto le cuesta traducir a la vez. Pensada para portátiles antiguos (la Zenbook UX32VD: 2 núcleos
// y 4 hilos), donde el modelo de español ocupa casi un núcleo.
//
// Cada medición pasa los primeros 44 s de la prueba estándar por el mismo camino que la aplicación, al ritmo real
// (js/bench-live.js). El reparto actual se mide al principio y al final: la diferencia entre las dos es lo que varía el
// equipo por sí solo (calor, otros programas), y una mejora menor que eso no se tiene en cuenta.
// El texto no cambia con los hilos: solo la rapidez.

import { runLive } from './bench-live.js';
import { krokoThreads } from './kroko-models.js';
import { baseEngine, chromeState } from './mt-bench.js';

const SR = 16000;
export const CLIP_S = 44.2; // hasta la pausa que sigue a la sexta frase
const MIN_GAIN = 0.1;       // mejora mínima (10 %) para recomendar un cambio
const LAG_SLACK = 1.05;     // el retraso no puede empeorar más de un 5 %

const same = (a, b) => a.en === b.en && a.es === b.es;
export const threadsText = (t) => `inglés ${t.en}, español ${t.es}`;

// Repartos que se comparan, sin el actual.
export function threadOptions(current, cores, isolated) {
  if (!isolated || cores < 2) return []; // sin SharedArrayBuffer solo se puede usar un hilo por modelo
  const all = [{ en: 1, es: 1 }, { en: 1, es: 2 }, { en: 2, es: 2 }];
  if (cores >= 8) all.push({ en: 2, es: 4 }); else if (cores >= 4) all.push({ en: 1, es: 3 });
  return all.filter((t) => !same(t, current));
}

const pctl = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };
const mean = (a) => a.reduce((n, x) => n + x, 0) / a.length;

// rows: mediciones sin traducción, con la actual en primer y último lugar. Devuelve { current, drift, best, gain }.
export function decide(rows) {
  const ok = rows.filter((r) => !r.incomplete);
  const cur = ok.filter((r) => r.current);
  if (!cur.length) return null;
  const load = mean(cur.map((r) => r.rtf.max)), p90 = mean(cur.map((r) => r.live.p90));
  const lag = Math.max(...cur.map((r) => r.maxLag));
  const drift = cur.length > 1 ? Math.abs(cur[0].rtf.max - cur[1].rtf.max) / load : 0;
  const good = ok.filter((r) => !r.current && r.live.p90 <= p90 * LAG_SLACK && r.maxLag <= lag + 0.5).sort((a, b) => a.rtf.max - b.rtf.max)[0];
  const gain = good ? 1 - good.rtf.max / load : 0;
  return { load, p90, drift, best: good && gain >= Math.max(MIN_GAIN, 1.5 * drift) ? good : null, gain };
}

export const verdict = (load) => (load < 0.5 ? 'va sobrado' : load < 0.8 ? 'va justo: con otros programas abiertos el texto puede retrasarse'
  : load < 1 ? 'al límite: el texto se retrasa a ratos' : 'no da abasto: el texto se va retrasando');

// audio: referencia estándar completa (16 kHz). onStep(texto, fracción total); onRow(fila) al terminar cada medición.
export async function runPerf({ audio, onStep, onRow = () => {}, signal }) {
  const clip = audio.slice(0, Math.round(CLIP_S * SR));
  const current = { en: krokoThreads('en'), es: krokoThreads('es') };
  const options = threadOptions(current, navigator.hardwareConcurrency || 1, !!self.crossOriginIsolated);
  const plan = [{ threads: current, current: true }, ...options.map((threads) => ({ threads }))];
  if (options.length) plan.push({ threads: current, current: true, repeat: true });
  // La traducción se mide con el reparto recomendado: es como quedaría la aplicación.
  const bases = ['firefox'];
  if ((await chromeState()).ok) bases.push('chrome');
  const total = plan.length + bases.length;
  const rows = [];
  let step = 0;

  const measure = async (p, translate) => {
    const name = `${step + 1} de ${total}: hilos ${threadsText(p.threads)}${translate ? `, traduciendo con ${translate.name}` : p.repeat ? ' (repetición)' : p.current ? ' (los actuales)' : ''}`;
    onStep(`Rendimiento, medición ${name}. Preparando…`, step / total);
    const jobs = [], waits = [], trMs = [];
    let queue = Promise.resolve();
    const r = await runLive({
      audio: clip, segments: [], useThreads: p.threads, signal,
      onLoad: (m) => { if (m.type === 'progress' && m.status !== 'done' && m.loaded && m.total) onStep(`Rendimiento, medición ${name}. Preparando los modelos…`, step / total); },
      onProgress: (f) => onStep(`Rendimiento, medición ${name}. Mantenga esta pestaña a la vista y no use el equipo.`, (step + f) / total),
      // Como la aplicación: una frase detrás de otra, en cuanto cada una es definitiva.
      onLine: translate && ((line) => {
        const at = performance.now();
        queue = queue.then(async () => {
          const a = performance.now();
          await translate.engine.translate(line);
          trMs.push(performance.now() - a); waits.push(performance.now() - at);
        }).catch((e) => { jobs.push(String(e && e.message || e)); });
      }),
    });
    await queue;
    step++;
    const row = { ...p, translate: translate ? translate.name : '', rtf: r.rtf, live: r.engineLat, final: r.finalLat, maxLag: r.maxLag, loadS: r.loadS, incomplete: r.incomplete,
      tr: translate ? { p50: pctl(waits, 0.5), p90: pctl(waits, 0.9), n: waits.length, error: jobs[0] || '' } : null };
    rows.push(row); onRow(row);
    return row;
  };

  for (const p of plan) await measure(p, null);
  const d = decide(rows);
  const threads = d && d.best ? d.best.threads : current;
  for (const base of bases) {
    const name = base === 'chrome' ? 'Chrome' : 'Firefox Translations';
    onStep(`Rendimiento: preparando ${name}…`, step / total);
    let engine;
    try {
      engine = await baseEngine(base, (t) => onStep(`Rendimiento: ${name}, ${t}`, step / total));
      for (const [lang, text] of [['en', 'Good morning.'], ['es', 'Buenos días.']]) await engine.translate({ lang, text });
    } catch (e) { step++; const row = { threads, translate: name, error: String(e && e.message || e) }; rows.push(row); onRow(row); continue; }
    await measure({ threads }, { name, engine });
  }
  return { rows, current, options: options.length, ...(d || { best: null, drift: 0, gain: 0, load: null }) };
}
