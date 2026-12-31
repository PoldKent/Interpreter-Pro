// Parte «Uso real» de la página de pruebas (prueba.html): repite el mismo audio con lo que hay abierto en una llamada de
// verdad. En calma, un portátil antiguo parece sobrado (carga 0,5) y en la llamada real, con un vídeo de YouTube en otra
// pestaña y la traducción activada, se queda sin procesador (0,95) y se salta palabras. Aquí se hace todo a la vez:
//   · los dos modelos, saltando lo atrasado con las mismas reglas que la aplicación (APP_LATE_S);
//   · la traducción de cada frase, con el traductor que usa la aplicación en este equipo;
//   · los subtítulos de la aplicación, dibujados en la página;
//   · un vídeo VP9 de 1280 × 720, como los de YouTube (audio/video-de-fondo.webm), siempre el mismo.
// La diferencia con la medición en calma son las palabras que cuesta usar el equipo. Los repartos de hilos también se
// comparan con esa carga: sin ella, dos que se comportan muy distinto parecen iguales.

import { ui } from './i18n.js';
import { runLive, APP_LATE_S } from './bench-live.js';
import { krokoThreads } from './kroko-models.js';
import { missingWords } from './bench-score.js';

const SR = 16000;
export const CLIP_S = 44.2;     // hasta la pausa que sigue a la sexta frase de la prueba estándar
export const REAL_MAX_S = 180;  // de un audio propio más largo, solo el principio
const MIN_GAIN = 0.1;           // mejora mínima (10 %) para recomendar otro reparto
const LAG_SLACK = 1.05;         // el texto no puede llegar más de un 5 % más tarde
const SKIP_S = 1;               // segundos saltados de menos que ya son una mejora

const same = (a, b) => a.en === b.en && a.es === b.es;
export const threadsText = (t) => ui`inglés ${t.en}, español ${t.es}`;

// Repartos que se comparan, sin el actual.
export function threadOptions(current, cores, isolated) {
  if (!isolated || cores < 2) return []; // sin SharedArrayBuffer solo se puede usar un hilo por modelo
  const all = [{ en: 1, es: 1 }, { en: 1, es: 2 }, { en: 2, es: 2 }];
  if (cores >= 8) all.push({ en: 2, es: 4 }); else if (cores >= 4) all.push({ en: 1, es: 3 });
  return all.filter((t) => !same(t, current));
}

const mean = (a) => a.reduce((n, x) => n + x, 0) / a.length;

// rows: mediciones con la carga puesta, con el reparto actual en primer y último lugar. Primero cuenta no perder audio;
// si ninguno pierde, gana el que menos ocupa el procesador. Devuelve { load, skipped, drift, best, gain }.
export function decide(rows) {
  const ok = rows.filter((r) => !r.incomplete);
  const cur = ok.filter((r) => r.current);
  if (!cur.length) return null;
  const load = mean(cur.map((r) => r.rtf.max)), p90 = mean(cur.map((r) => r.live.p90)), lost = mean(cur.map((r) => r.skipped));
  const noise = Math.max(SKIP_S, cur.length > 1 ? 1.5 * Math.abs(cur[0].skipped - cur[1].skipped) : 0);
  const drift = cur.length > 1 ? Math.abs(cur[0].rtf.max - cur[1].rtf.max) / load : 0;
  const good = ok.filter((r) => !r.current && r.live.p90 <= p90 * LAG_SLACK && r.skipped <= lost + 0.1)
    .sort((a, b) => (Math.abs(a.skipped - b.skipped) >= SKIP_S ? a.skipped - b.skipped : a.rtf.max - b.rtf.max))[0];
  const gain = good ? 1 - good.rtf.max / load : 0;
  const clear = good && (lost - good.skipped >= noise || gain >= Math.max(MIN_GAIN, 1.5 * drift));
  return { load, p90, skipped: lost, drift, best: clear ? good : null, gain };
}

// ¿Aguanta el equipo una llamada con todo abierto? Un vídeo a tirones también cuenta: el equipo tiene que seguir siendo
// cómodo para trabajar. missing: parte de las palabras que se pierden respecto a la calma.
export function realLevel({ rtf, maxLag, skipped, seconds, missing = 0, incomplete, videoLost = 0 }) {
  if (incomplete || skipped.total > seconds * 0.05 || missing > 0.05) return 'mal';
  if (skipped.total > 0.5 || missing > 0.02 || rtf.max >= 0.8 || maxLag > 3 || videoLost > 0.1) return 'justo';
  return 'bien';
}

// Vídeo de fondo: siempre el mismo trabajo para el procesador. Devuelve { stop() → parte de fotogramas perdidos o null }.
async function playVideo(video) {
  const url = URL.createObjectURL(await (await fetch('audio/video-de-fondo.webm')).blob());
  video.src = url; video.muted = true; video.loop = true;
  await video.play();
  const count = () => { const q = video.getVideoPlaybackQuality ? video.getVideoPlaybackQuality() : null; return q && { all: q.totalVideoFrames, lost: q.droppedVideoFrames }; };
  const a = count();
  return { stop() {
    const b = count(); video.pause(); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url);
    return a && b && b.all > a.all ? (b.lost - a.lost) / (b.all - a.all) : null;
  } };
}

const realClip = (audio, segments) => (audio.length > REAL_MAX_S * SR && !segments.length ? audio.slice(0, REAL_MAX_S * SR) : audio);

// Una medición con todo abierto a la vez. corrector: TinyCorrector ya cargado (js/tinyasr.js).
async function measureLoaded({ translator, stage, settings, late = true, onStep, signal, corrector = null }, x, segs, threads, label, from, to) {
  onStep(ui`${label}: preparando…`, from);
  let video = null, videoError = '', run;
  try {
    run = await runLive({
      audio: x, segments: segs, useThreads: threads, signal, late: late ? APP_LATE_S : 0, corrector,
      captions: { root: stage.captions, settings }, translate: translator && translator.translate,
      beforePlay: async () => { try { video = await playVideo(stage.video); } catch (e) { videoError = String(e && e.message || e); } },
      onProgress: (f) => onStep(label, from + (to - from) * f),
    });
  } finally { if (video) video = { lost: video.stop() }; }
  return { ...run, videoLost: video ? video.lost : null, videoError };
}

// audio: 16 kHz; segments: texto correcto (o []); calm: medición en calma del mismo audio (o null); translator:
// { name, translate(línea) }; stage: { video, captions }; late: si la aplicación se salta lo atrasado en este equipo;
// search: comparar repartos de hilos si el equipo no va sobrado. onStep(texto, fracción).
export async function runReal({ audio, segments, calm, search = false, ...load }) {
  const { translator } = load, current = { en: krokoThreads('en'), es: krokoThreads('es') };
  const measure = (...a) => measureLoaded(load, ...a);
  const clip = realClip(audio, segments);
  const share = search ? 0.45 : 1;
  const r = await measure(clip, segments, current, ui('Uso real: escuchando, traduciendo y con un vídeo abierto'), 0, share);
  const out = { ...r, current, translator: translator ? translator.name : '', calm: calm ? { rtf: calm.rtf, detail: calm.detail } : null, rows: [], best: null };
  if (calm && calm.lines.length) {
    const end = clip.length / SR;
    out.vsCalm = missingWords(calm.lines.filter((l) => l.end <= end + 0.5), r.lines);
  }
  // Palabras que cuesta el equipo ocupado: con texto correcto, los errores de más; si no, las que faltan y en calma estaban.
  out.missing = r.detail && calm && calm.detail ? Math.max(0, r.detail.rate - calm.detail.rate) : out.vsCalm && out.vsCalm.words ? out.vsCalm.lost / out.vsCalm.words : 0;
  out.level = realLevel({ ...r, missing: out.missing });

  const options = threadOptions(current, navigator.hardwareConcurrency || 1, !!self.crossOriginIsolated);
  out.searchable = options.length > 0;
  if (search && options.length && (out.level !== 'bien' || r.rtf.max >= 0.5)) {
    const plan = [{ threads: current, current: true }, ...options.map((threads) => ({ threads })), { threads: current, current: true, repeat: true }];
    for (const [i, p] of plan.entries()) {
      const at = (k) => share + (1 - share) * k / plan.length;
      const x = await measure(audio.slice(0, Math.round(CLIP_S * SR)), [], p.threads, ui`Buscando el ajuste más rápido (${i + 1} de ${plan.length})`, at(i), at(i + 1));
      out.rows.push({ ...p, rtf: x.rtf, live: x.engineLat, final: x.finalLat, maxLag: x.maxLag, skipped: x.skipped.total, incomplete: x.incomplete });
    }
    Object.assign(out, { search: decide(out.rows) });
    out.best = out.search && out.search.best;
  }
  return out;
}

// La misma medición con el corrector de turnos (js/tinyasr.js) trabajando a la vez. use: resultado de runReal con el mismo
// audio, para saber cuánto cuesta. Devuelve la medición con el veredicto: ¿cabe el corrector en este equipo?
export async function runCorrected({ audio, segments, use, ...load }) {
  const current = { en: krokoThreads('en'), es: krokoThreads('es') };
  const r = await measureLoaded(load, realClip(audio, segments), segments, current, ui('Corrector: escuchando, traduciendo, corrigiendo y con un vídeo abierto'), 0, 1);
  return { ...r, use, level: correctorLevel(r, use) };
}
// Mal: por su culpa se pierde audio o el vídeo va a tirones, o no le da tiempo a corregir. Lo que ya iba mal sin él no cuenta.
export function correctorLevel(r, use) {
  const f = r.fix, lost = r.skipped.total - use.skipped.total, video = (r.videoLost || 0) - (use.videoLost || 0);
  if (r.incomplete || lost > r.seconds * 0.02 || video > 0.15 || !f.applied || f.load >= 0.9 || f.dropped > f.turns / 4) return 'mal';
  if (lost > 0.5 || video > 0.05 || r.rtf.max >= 0.8 || r.maxLag > 3 || f.dropped || f.delay.p90 > 15) return 'justo';
  return 'bien';
}
