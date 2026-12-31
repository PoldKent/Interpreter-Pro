// Prueba del texto en vivo tal como funciona la aplicación (página prueba.html): dos Web Workers con Kroko (inglés y
// español, js/kroko-worker.js, cada uno en su núcleo), el detector de frases y la elección de idioma en la página,
// y el audio entregado al ritmo real, en bloques de 0,1 s, como lo entrega la captura de sonido.
// A diferencia de bench-core (que mide el retraso propio del modelo, igual en todos los equipos), aquí el retraso se
// mide con el reloj: desde que se pronuncia cada palabra hasta que el motor la entrega a la pantalla, incluido el
// tiempo de cálculo de ESTE equipo. Se estima además cuándo la ve el usuario con el efecto palabra a palabra de la
// ventana de subtítulos (js/captions-view.js), que reparte cada bloque de texto en el tiempo.
import { ui, workerOpts } from './i18n.js';
import { analyze } from './bench-stalls.js';
import { watchCpu } from './slowdown.js';
import { Segmenter } from './audio.js';
import { DualStream } from './kroko.js';
import { SEGMENTATION, wer, spellNumbers } from './bench-core.js';
import { detail, erased } from './bench-score.js';
import { CaptionsView } from './captions-view.js';
import { krokoThreads } from './kroko-models.js';
import { SilenceGate } from './silence-gate.js';

const SR = 16000;
const BLOCK = 1600; // 0,1 s, como la captura
const MIN_VOICED = 15; // igual que main.js
// Como LATE_S de main.js: con más audio que este esperando, la aplicación salta a lo más reciente (bench/pruebas comprueba
// que coincidan).
export const APP_LATE_S = 8;
const BLOCK_S = 1.28; // audio de cada bloque de los modelos
const TAIL_BLOCKS = 25; // 2,5 s de silencio al final para que se cierre la última frase

const pctl = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };

// Temporizador que no se frena: los temporizadores de la página se ralentizan si la pestaña queda en segundo plano;
// los mensajes de un Worker, no.
function ticker(ms) {
  const src = `setInterval(() => postMessage(0), ${ms});`;
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  const w = new Worker(url);
  URL.revokeObjectURL(url);
  return w;
}

// Reproduce el revelado palabra a palabra de CaptionsView (mismos intervalos) para saber cuándo se ve cada palabra.
class TyperModel {
  constructor() { this.words = 0; this.shown = 0; this.last = 0; this.onReveal = null; }
  set(count, now) {
    if (!count) { this.words = 0; this.shown = 0; return; }
    if (this.shown > count) this.shown = count;
    this.words = count;
    this.last = Math.max(this.last, now - 150); // el tiempo sin palabras por mostrar no cuenta
    this.tick(now);
  }
  // Fin de frase: el texto provisional completo pasa a la lista (se ve entero al momento).
  flushAll(now) { for (let i = this.shown; i < this.words; i++) this.onReveal(i, now); this.words = 0; this.shown = 0; }
  tick(now) {
    const backlog = this.words - this.shown;
    if (backlog <= 0) return;
    const interval = backlog >= 10 ? 55 : backlog >= 5 ? 90 : 150;
    if (now - this.last < interval) return;
    const due = this.last ? Math.floor((now - this.last) / interval) : 1;
    const n = Math.min(this.words, this.shown + due * (backlog > 20 ? 3 : backlog > 12 ? 2 : 1));
    for (let i = this.shown; i < n; i++) this.onReveal(i, now);
    this.shown = n; this.last = now;
  }
}

// Los subtítulos de la aplicación, dibujados de verdad en `root` (también cuestan procesador), sin tocar el historial.
class Subtitles {
  constructor(root, settings) {
    this.lines = []; this.live = null; this.fn = null;
    this.view = new CaptionsView(root, this, settings);
  }
  subscribe(fn) { this.fn = fn; return () => { this.fn = null; }; }
  emit(ev) { if (this.fn) this.fn(ev); }
  show(live) { this.live = live; this.emit({ type: 'live', live }); }
  add(part) {
    const line = { id: this.lines.length + 1, t: Date.now(), lang: part.lang, text: part.text };
    this.lines.push(line); this.live = null;
    this.emit({ type: 'add', line, clearLive: true });
    return line;
  }
  revise(line, text) { line.text = text; this.emit({ type: text ? 'update' : 'remove', line }); }
  translated(line, text) { line.tr = text; this.emit({ type: 'tr', line }); }
  destroy() { this.view.destroy(); }
}

// Momento (segundos de audio) en que empieza cada palabra del texto provisional, a partir de las piezas del modelo.
function wordTimes(toks) {
  const out = [];
  for (const x of toks) {
    if (/^\s*[.,;:!?]+\s*$/.test(x.tok) && !out.length) continue; // puntuación inicial (dropLeadingPunct)
    if (!out.length || /^\s/.test(x.tok)) out.push(x.t);
  }
  return out;
}

// load: parte del tiempo que el corrector ocupa un procesador; factor: lo que tarda en oír un segundo de audio.
function fixStats(s, seconds, before) {
  const { delays, ...rest } = s;
  return { ...rest, load: s.ms / 1000 / seconds, factor: s.audio ? s.ms / 1000 / s.audio : null, delay: { p50: pctl(delays, 0.5), p90: pctl(delays, 0.9), max: pctl(delays, 1) }, before };
}

// audio: Float32Array a 16 kHz; segments: referencia (vacía si no hay texto correcto: entonces no se puntúa);
// onLoad(msg) recibe el progreso de la descarga; onProgress(fraction, textoDefinitivo); collectAudio: guarda el audio
// de cada frase para la corrección con GPU; play: además lo reproduce por los altavoces, sincronizado, para que lo
// oiga Live Captions (programa de Windows 11); beforePlay(): se espera antes de empezar (Live Captions lista);
// onStart(start): momento (performance.now) en que empieza a sonar el audio.
// idlePause: pausa de los modelos en los silencios largos, igual que la aplicación (js/silence-gate.js).
// feed: audio que reciben los modelos si es distinto del que suena (por ejemplo, el mismo audio con reducción de
// ruido); misma longitud que audio. Live Captions oye siempre `audio`.
// late: segundos de audio atrasado a partir de los que se salta a lo más reciente, como la aplicación sin tarjeta gráfica
// (0: no se salta nada, para medir la precisión con todo el audio). captions: { root, settings } para dibujar los
// subtítulos de la aplicación. translate(línea): traduce cada frase definitiva, una detrás de otra.
// corrector: TinyCorrector ya cargado (js/tinyasr.js) que corrige cada turno cuando termina; sus cifras van en `fix`.
// useThreads: { en, es } hilos de cada modelo (si no, los de la aplicación);
// signal: AbortSignal para detener la prueba.
export async function runLive({ audio, feed = null, segments, onLoad, onProgress, collectAudio = false, play = false, beforePlay = null, onStart = null, idlePause = true,
  useThreads = null, signal = null, late = 0, captions = null, translate = null, corrector = null }) {
  const t0 = performance.now();
  if (signal) signal.throwIfAborted();
  const workers = {}, threads = { en: 1, es: 1 };
  const ms = { en: 0, es: 0 }, maxLag = { en: 0, es: 0 };
  const blocks = [], notes = [], pressure = { cpu: '' }; // para explicar los atrasos (js/bench-stalls.js)
  let onTokens = null;
  const fail = (m) => new Error(m.message + (m.download && m.download.message ? ' — ' + m.download.message : ''));

  // 1. Carga de los dos modelos, cada uno en su Worker (igual que StreamEngine.load en main.js).
  try {
    await Promise.all(['en', 'es'].map((lang) => new Promise((resolve, reject) => {
      const w = new Worker(new URL('./kroko-worker.js', import.meta.url), workerOpts());
      workers[lang] = w;
      w.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'ready') { threads[lang] = m.threads || 1; resolve(); }
        else if (m.type === 'error') { if (onTokens) onTokens(null, fail(m)); else reject(fail(m)); }
        else if (m.type === 'tokens') { if (onTokens) onTokens(m); }
        else if (onLoad) onLoad(m);
      };
      w.onerror = (ev) => reject(new Error(ev.message || ui('no se pudo iniciar el motor de reconocimiento')));
      w.postMessage({ type: 'load', lang, threads: useThreads ? useThreads[lang] : krokoThreads(lang) });
      if (signal) signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    })));
  } catch (err) {
    for (const w of Object.values(workers)) w.terminate();
    throw err;
  }

  const loadS = (performance.now() - t0) / 1000;
  if (beforePlay) await beforePlay();

  if (late) for (const w of Object.values(workers)) w.postMessage({ type: 'late', seconds: late });

  // 2. Reproducción al ritmo real.
  const seg = new Segmenter(SEGMENTATION);
  let dual = new DualStream(['en', 'es']);
  const skipped = { en: 0, es: 0 }, skips = []; // audio que se saltó por falta de procesador
  const subs = captions ? new Subtitles(captions.root, captions.settings) : null;
  const tr = { ms: [], shown: [], lines: [], error: '' };
  let trQueue = Promise.resolve();
  const synced = { en: true, es: true }; // falso desde que se pide un reinicio hasta que el modelo lo confirma
  const lines = [];
  const engineLat = [], screenLat = [], finalLat = [];
  const segAudio = new Map(), segHint = new Map(), corr = [];
  const total = Math.ceil(audio.length / BLOCK) * BLOCK + TAIL_BLOCKS * BLOCK;
  const typer = new TyperModel();
  let liveKey = null, liveTimes = [], liveSeen = 0; // frase en curso: tiempos de sus palabras y cuántas llegaron
  let fed = 0, pos = 0, start = 0, finished = false; // fed: muestras enviadas a los modelos; pos: muestras reproducidas
  // Pausa en silencios largos: los modelos solo cuentan el audio recibido; base = muestras no enviadas. Los tiempos de
  // los modelos se pasan a tiempo real sumándolas (al reanudar no queda ninguna frase pendiente de la etapa anterior).
  const gate = new SilenceGate({ enabled: idlePause });
  let base = 0;
  const toReal = (t) => t + base / SR;
  // Palabras de cada modelo con el momento del audio (tiempo real) en que se dijeron (para medir el retraso de Live Captions).
  const krokoWords = { en: [], es: [] };

  const now = () => performance.now();
  const wall = () => (now() - start) / 1000; // segundos desde que empezó a «sonar» el audio
  typer.onReveal = (i, at) => { if (i < liveTimes.length) screenLat.push((at - start) / 1000 - toReal(liveTimes[i])); };

  const newLine = (part, end) => {
    const line = { text: part.text, lang: part.lang, end };
    lines.push(line);
    const row = line.row = subs && subs.add(part);
    if (translate) trQueue = trQueue.then(async () => {
      const a = now(), text = await translate(part);
      tr.ms.push(now() - a); tr.shown.push(wall() - end); tr.lines.push(line.tr = { lang: part.lang, text });
      if (row) subs.translated(row, text);
    }).catch((e) => { tr.error = tr.error || String(e && e.message || e); });
    return line;
  };
  // Corrección de los turnos: cambia las líneas y las traduce otra vez, como la aplicación con Whisper.
  const segLines = new Map(), raw = [];
  if (corrector) corrector.begin({
    speaking: () => !!seg.seg || dual.pending.length > 0,
    linesOf: (items) => { const l = items.map((x) => (segLines.get(x.seg) || [])[x.part]); return l.every(Boolean) ? l : null; },
    apply: (list, texts, lang) => list.forEach((line, i) => {
      if (texts[i] === line.text) return;
      line.text = texts[i];
      if (line.row) subs.revise(line.row, line.text);
      if (translate) trQueue = trQueue.then(async () => {
        const text = texts[i] ? await translate({ text: texts[i], lang }) : '';
        if (line.tr) line.tr.text = text;
        if (line.row) subs.translated(line.row, text);
      }).catch((e) => { tr.error = tr.error || String(e && e.message || e); });
    }),
  });
  const deliver = () => {
    for (const p of dual.ready()) {
      if (p.text) {
        const made = (p.parts.length ? p.parts : [{ text: p.text, lang: p.lang }]).map((part) => newLine(part, toReal(p.end)));
        if (corrector) { segLines.set(p.id, made); raw.push(...made.map((l) => ({ text: l.text, lang: l.lang }))); }
        finalLat.push(wall() - toReal(p.end));
        if (collectAudio && segAudio.has(p.id)) corr.push({ id: p.id, end: toReal(p.end), kroko: { text: p.text, lang: p.lang, parts: p.parts }, audio: segAudio.get(p.id), hint: segHint.get(p.id) });
      }
      if (corrector) corrector.final({ segment: p.id, text: p.text, lang: p.lang, parts: p.parts });
      segAudio.delete(p.id); segHint.delete(p.id);
    }
  };

  let before = [], erasedWords = 0; // palabras en vivo que cambiaron después de mostrarse
  const updateLive = () => {
    const live = dual.live();
    const after = dual.pending.length ? dual.pending[dual.pending.length - 1].end : -1;
    if (after !== liveKey) { liveKey = after; liveSeen = 0; liveTimes = []; before = []; typer.set(0); }
    if (!live.text) { typer.set(0); return; }
    const shown = live.text.split(/\s+/).filter(Boolean), count = shown.length;
    erasedWords += erased(before, shown); before = shown;
    if (subs) subs.show({ text: live.text, lang: live.lang });
    const times = wordTimes(dual.toks[live.lang].filter((x) => x.t > after));
    liveTimes = times;
    // Retraso del motor: cada palabra nueva desde que se pronunció hasta que llega a la pantalla.
    const n = Math.min(count, times.length);
    for (let i = liveSeen; i < n; i++) engineLat.push(wall() - toReal(times[i]));
    if (n > liveSeen) liveSeen = n;
    typer.set(count, now());
  };

  // Momento (reloj de pared) del último avance de cualquiera de los dos modelos.
  const lastUntil = { en: 0, es: 0 };
  const breakNext = { en: false, es: false }; // la última pieza de Kroko terminó en espacio
  let lastAdvance = 0;
  const checkDone = () => { if (finished && !dual.pending.length && Math.min(dual.until.en, dual.until.es) >= (audio.length - base) / SR) resolveDone(); };
  let resolveDone, rejectDone, incomplete = false;
  const done = new Promise((res, rej) => { resolveDone = res; rejectDone = rej; });
  done.catch(() => {}); // si se detiene mientras se prepara la reproducción, el error se recoge más abajo
  if (signal) { if (signal.aborted) rejectDone(signal.reason); else signal.addEventListener('abort', () => rejectDone(signal.reason), { once: true }); }
  onTokens = (m, err) => {
    if (err) { rejectDone(err); return; }
    if (m.reset) { synced[m.lang] = true; return; }
    if (!synced[m.lang]) return;
    for (const x of m.toks) {
      const list = krokoWords[m.lang];
      // Una pieza que es solo un espacio separa palabras: la siguiente empieza una nueva aunque no lleve espacio.
      if (!x.tok.trim()) { if (x.tok) breakNext[m.lang] = true; continue; }
      if (!list.length || breakNext[m.lang] || /^\s/.test(x.tok)) list.push({ w: x.tok.trim(), t: toReal(x.t) });
      else list[list.length - 1].w += x.tok;
      breakNext[m.lang] = /\s$/.test(x.tok);
    }
    // Igual que StreamEngine.onTokens en main.js: tramo saltado.
    if (m.gap && dual.skip(m.gap.from, m.gap.to, !!seg.seg || dual.pending.length > 0, m.lang)) {
      skipped[m.lang] += m.gap.to - m.gap.from; skips.push([toReal(m.gap.from), toReal(m.gap.to)]);
    }
    dual.add(m.lang, m.toks, m.until);
    ms[m.lang] += m.ms || 0;
    if (m.ms) blocks.push({ t: wall(), lang: m.lang, ms: m.ms, lag: fed / SR - m.until });
    maxLag[m.lang] = Math.max(maxLag[m.lang], fed / SR - m.until); // fed: muestras enviadas (tiempo de los modelos)
    if (m.until > lastUntil[m.lang]) { lastUntil[m.lang] = m.until; lastAdvance = wall(); }
    deliver();
    const mem = m.lang === 'en' && m.ms ? dual.memory(seg.seg ? dual.live() : null) : null;
    if (mem) workers.es.postMessage({ type: 'memory', ...mem });
    if (seg.seg) updateLive();
    checkDone();
  };

  const send = (block) => {
    fed += block.length;
    for (const w of Object.values(workers)) w.postMessage({ type: 'audio', samples: block });
  };
  // Igual que StreamEngine.resumed en main.js: con r.reset, secuencia nueva desde el primer bloque guardado.
  const resumed = (r) => {
    if (!r) return;
    if (r.reset) {
      base += fed + r.skipped; fed = 0;
      dual = new DualStream(['en', 'es']).follow(dual);
      synced.en = synced.es = false;
      lastUntil.en = lastUntil.es = 0; // el tiempo de los modelos vuelve a empezar
      for (const w of Object.values(workers)) w.postMessage({ type: 'reset' });
    } else base += r.skipped;
    for (const b of r.blocks) send(b);
  };
  // Mismo orden que la aplicación (onSamples en main.js): pausa, detector de frases y decisión de pausar o reanudar.
  const push = (block) => {
    const b = gate.take(block);
    if (b) send(b);
    for (const ev of seg.push(block)) {
      if (ev.type === 'end' && ev.seg.voiced >= MIN_VOICED) {
        if (collectAudio) { segAudio.set(ev.seg.id, Segmenter.audioOf(ev.seg)); const lv = dual.live(); segHint.set(ev.seg.id, { lang: lv.lang, text: lv.text }); }
        if (corrector) corrector.hear(ev.seg.id, Segmenter.audioOf(ev.seg), (ev.seg.start - base) / SR);
        typer.flushAll(now());
        dual.endPhrase(ev.seg.id, Math.max(0, (ev.seg.end - base) / SR));
        deliver();
      }
    }
    resumed(gate.update(block, { open: !!seg.seg, busy: dual.pending.length > 0, thr: seg.thr() }));
  };

  let ctx = null;
  start = now();
  if (play) {
    // El audio suena por la salida predeterminada de Windows (la que oye Live Captions) al mismo tiempo que el motor
    // lo recibe. El motor empieza a recibirlo cuando empieza a sonar.
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    await ctx.resume();
    const buf = ctx.createBuffer(1, audio.length, SR);
    buf.copyToChannel(audio, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const lead = 0.2;
    src.start(ctx.currentTime + lead);
    start = now() + (lead + (ctx.baseLatency || 0) + (ctx.outputLatency || 0)) * 1000;
  }
  if (onStart) onStart(start);
  const unwatch = watchCpu(pressure);
  let lastTick = now(), lastNote = 0, lastShown = 0, lastFull = false, froze = 0;
  const tick = ticker(20);
  tick.onmessage = () => {
    froze = Math.max(froze, now() - lastTick); lastTick = now();
    if (now() - lastNote >= 1000) { lastNote = now(); notes.push({ t: wall(), cpu: pressure.cpu, hidden: document.hidden, froze }); froze = 0; }
    const due = Math.min(total, Math.floor((now() - start) / 1000 * SR / BLOCK) * BLOCK);
    while (pos + BLOCK <= due) {
      const input = feed || audio;
      const block = pos < input.length ? input.slice(pos, Math.min(pos + BLOCK, input.length)) : new Float32Array(BLOCK);
      const pad = block.length < BLOCK ? (() => { const b = new Float32Array(BLOCK); b.set(block); return b; })() : block;
      pos += BLOCK;
      push(pad);
      if (!finished && pos >= total) {
        finished = true;
        resumed(gate.resume());
        const last = seg.flush(); if (last && last.voiced > 6) {
          if (corrector) corrector.hear(last.id, Segmenter.audioOf(last), (last.start - base) / SR);
          dual.endPhrase(last.id, Math.max(0, (last.end - base) / SR));
        }
        deliver();
      }
    }
    typer.tick(now());
    // Dos veces por segundo: redibujar la página en cada paso (50 por segundo) le quitaba procesador a lo que se mide.
    if (onProgress && (now() - lastShown >= 500 || (finished && !lastFull))) {
      lastShown = now(); lastFull = finished;
      onProgress(Math.min(1, pos / audio.length), lines.map((l) => l.text).join(' '));
    }
    // En un equipo saturado los modelos terminan después del audio: se espera mientras sigan avanzando.
    // Si ninguno avanza durante 30 s (o pasan 3 veces la duración del audio), se termina con lo que haya.
    checkDone();
    if (finished && (wall() - Math.max(total / SR, lastAdvance) > 30 || wall() > 3 * total / SR + 60)) { incomplete = true; resolveDone(); }
  };

  try { await done; } finally { unwatch(); tick.terminate(); for (const w of Object.values(workers)) w.terminate(); if (ctx) ctx.close(); }
  if (corrector) await corrector.finish(30000);
  await Promise.race([trQueue, new Promise((r2) => setTimeout(r2, 20000))]);
  if (subs) subs.destroy();

  const seconds = audio.length / SR;
  // Carga por bloque escuchado, como la muestra Información técnica: lo que se saltó o no se envió no la rebaja.
  const load = (l) => { const n = blocks.filter((b) => b.lang === l).length; return n ? +(ms[l] / 1000 / (n * BLOCK_S)).toFixed(3) : 0; };
  // Tramos saltados sin contar dos veces lo que se saltaron los dos modelos.
  let gone = 0, edge = -1;
  for (const [a, b] of skips.sort((x, y) => x[0] - y[0])) { if (b > edge) gone += b - Math.max(a, edge); edge = Math.max(edge, b); }
  // Las cifras se puntúan escritas con letras en el idioma de su línea (ver spellNumbers).
  const sp = lines.map((l) => ({ text: spellNumbers(l.text, l.lang), lang: l.lang }));
  const hypAll = sp.map((l) => l.text).join(' ');
  const hypBy = { en: sp.filter((l) => l.lang === 'en').map((l) => l.text).join(' '), es: sp.filter((l) => l.lang === 'es').map((l) => l.text).join(' ') };
  const refAll = segments.map((s) => s.text).join(' ');
  const refBy = { en: segments.filter((s) => s.lang === 'en').map((s) => s.text).join(' '), es: segments.filter((s) => s.lang === 'es').map((s) => s.text).join(' ') };
  return {
    text: hypAll,
    lines: lines.filter((l) => l.text),
    detail: detail(segments, lines),
    phrases: lines.length,
    // true si la prueba terminó sin que los modelos llegaran al final del audio (faltará texto del final).
    incomplete,
    wer: segments.length ? { global: wer(refAll, hypAll), en: wer(refBy.en, hypBy.en), es: wer(refBy.es, hypBy.es) } : null,
    krokoWords,
    start,
    // Carga de cada modelo (por encima de 1, el equipo no da abasto).
    rtf: { en: load('en'), es: load('es'), max: Math.max(load('en'), load('es')) },
    skipped: { ...skipped, total: +gone.toFixed(1) },
    erased: erasedWords,
    tr: translate ? { p50: pctl(tr.shown, 0.5), p90: pctl(tr.shown, 0.9), ms: pctl(tr.ms, 0.5), n: tr.shown.length, lines: tr.lines, error: tr.error } : null,
    froze: Math.max(0, ...notes.map((x) => x.froze)), hidden: notes.some((x) => x.hidden),
    cpuHigh: notes.length ? notes.filter((x) => x.cpu === 'critical' || x.cpu === 'serious').length / notes.length : 0,
    seconds: +seconds.toFixed(1),
    loadS: +loadS.toFixed(1),
    engineLat: { p50: pctl(engineLat, 0.5), p90: pctl(engineLat, 0.9), n: engineLat.length },
    screenLat: { p50: pctl(screenLat, 0.5), p90: pctl(screenLat, 0.9), n: screenLat.length },
    finalLat: { p50: pctl(finalLat, 0.5), p90: pctl(finalLat, 0.9) },
    maxLag: +Math.max(maxLag.en, maxLag.es).toFixed(2),
    stalls: analyze(blocks, notes),
    threads,
    // Pausa en silencios largos: si estaba activa, veces que se pausó y fracción del audio que no se envió.
    idlePause: { on: idlePause, pauses: gate.stats.pauses, saved: gate.stats.seen ? +(gate.stats.skipped / gate.stats.seen).toFixed(3) : 0 },
    corr: collectAudio ? corr : undefined,
    // Corrector: su texto está en `lines`; before es lo que escribió Kroko en esta misma medición.
    fix: corrector ? fixStats(corrector.stats, seconds, { lines: raw, detail: detail(segments, raw) }) : null,
  };
}
