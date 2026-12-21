// Prueba de precisión (página prueba.html): mide el motor web de Interpreter Pro sobre un audio de referencia
// y arma un informe para comparar con Live Captions en el mismo equipo. El audio predeterminado es el mismo
// que reproduce el programa de Windows para Live Captions, de modo que las dos medidas sean comparables.
import { REFERENCIA, REFERENCIA_EXIGENTE } from './bench-ref.js';

// Pruebas disponibles: la estándar (90 s, voces limpias) y la exigente (3 min, acentos, turnos sin pausa, ruido, teléfono).
const PRUEBAS = {
  estandar: { ref: REFERENCIA, nombre: 'estándar (bilingüe, 89 s, voces limpias)' },
  exigente: { ref: REFERENCIA_EXIGENTE, nombre: 'EXIGENTE (bilingüe, 3 min: seis voces y acentos, turnos sin pausa, murmullo de sala de espera, llamada por altavoz)' },
};
import { correctedWer } from './bench-core.js';
import { runLive } from './bench-live.js';
import { mountReportMail } from './report-mail.js';
import { SPLIT_SILENCE, SPLIT_TURN } from './kroko.js';
import { denoiseSamples } from './audio.js';
import { makeChooser } from './bench-choose.js';
import { takeEngineLock } from './engine-lock.js';
import { LcCapture, referenceSegments } from './bench-lc.js';
import { audioRoute } from './audio-route.js';

const $ = (id) => document.getElementById(id);
const pct = (x) => (x * 100).toFixed(1).replace('.', ',') + ' %';
const num = (x) => (x == null ? '—' : String(x).replace('.', ','));
const secs = (x) => (x == null ? '—' : x.toFixed(2).replace('.', ',') + ' s');
// Igual que main.js: hasta 1,5 s por frase de prueba, corrección normal; hasta 8 s, corrección diferida (llega unos
// segundos después de la frase); más, la app no usaría la tarjeta gráfica.
const SLOW_GPU_MS = 1500;
const DEFERRED_GPU_MS = 8000;

// ---------- Información del equipo ----------

async function machineInfo() {
  const ua = navigator.userAgent;
  const m = {
    navegador: browserName(ua),
    nucleos: navigator.hardwareConcurrency || '?',
    memoria: navigator.deviceMemory ? navigator.deviceMemory + ' GB o más' : 'desconocida',
    so: await osVersion(ua),
    webgpu: 'no',
    adaptador: '',
  };
  try {
    if (navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        m.webgpu = 'sí';
        const info = adapter.info || (adapter.requestAdapterInfo && await adapter.requestAdapterInfo()) || {};
        m.adaptador = [info.vendor, info.architecture, info.description].filter(Boolean).join(' ') || '(sin detalle)';
      }
    }
  } catch (e) { /* sin WebGPU */ }
  return m;
}

function browserName(ua) {
  if (/Edg\//.test(ua)) return 'Edge ' + (ua.match(/Edg\/(\d+)/) || [])[1];
  if (/Chrome\//.test(ua)) return 'Chrome ' + (ua.match(/Chrome\/(\d+)/) || [])[1];
  if (/Firefox\//.test(ua)) return 'Firefox ' + (ua.match(/Firefox\/(\d+)/) || [])[1];
  if (/Version\/.*Safari/.test(ua)) return 'Safari ' + (ua.match(/Version\/(\d+)/) || [])[1];
  return 'navegador desconocido';
}
// Windows 11 se presenta como «Windows NT 10» en el agente de usuario; Chrome y Edge dan la versión real
// (platformVersion 13 o más en Windows 11).
async function osVersion(ua) {
  const name = osName(ua);
  try {
    if (name === 'Windows 10 u 11' && navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
      const v = await navigator.userAgentData.getHighEntropyValues(['platformVersion']);
      const major = parseInt(v.platformVersion, 10);
      if (major >= 13) return 'Windows 11';
      if (major > 0) return 'Windows 10';
    }
  } catch (e) { /* sin datos */ }
  return name;
}
function osName(ua) {
  if (/Windows NT 10/.test(ua)) return 'Windows 10 u 11';
  if (/Windows NT 6\.1/.test(ua)) return 'Windows 7';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac OS X/.test(ua)) return 'macOS';
  if (/Android/.test(ua)) return 'Android';
  if (/Linux/.test(ua)) return 'Linux';
  return 'sistema desconocido';
}

// ---------- Audio ----------

// Nivel de la música respecto de la voz (dB por debajo del nivel medio de la voz cuando se habla).
const MUSIC_LEVELS = { no: null, suave: 15, media: 8, fuerte: 3 };
// Nivel medio de la voz en los tramos con voz (bloques de 30 ms por encima de -40 dB del más fuerte).
function activeLevel(x) {
  const F = 480, e = [];
  for (let i = 0; i + F <= x.length; i += F) { let s = 0; for (let j = 0; j < F; j++) s += x[i + j] * x[i + j]; e.push(s / F); }
  const mx = e.reduce((a, v) => Math.max(a, v), 0);
  const act = e.filter((v) => v > mx * 1e-4);
  return Math.sqrt(act.reduce((a, v) => a + v, 0) / Math.max(1, act.length));
}
// Mezcla la música (repetida si es más corta) bajo la voz, al nivel pedido.
function mixMusic(speech, music, db) {
  let m2 = 0;
  for (let i = 0; i < music.length; i++) m2 += music[i] * music[i];
  const g = activeLevel(speech) / Math.max(1e-9, Math.sqrt(m2 / music.length)) / 10 ** (db / 20);
  const out = new Float32Array(speech.length);
  let peak = 0;
  for (let i = 0; i < out.length; i++) { out[i] = speech[i] + g * music[i % music.length]; peak = Math.max(peak, Math.abs(out[i])); }
  if (peak > 0.99) for (let i = 0; i < out.length; i++) out[i] *= 0.99 / peak; // sin saturar
  return out;
}

// Decodifica un ArrayBuffer de audio a Float32 mono a 16 kHz (lo que espera el motor).
async function decodeTo16k(arrayBuffer) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const tmp = new AC();
  const decoded = await tmp.decodeAudioData(arrayBuffer.slice(0));
  tmp.close();
  const SR = 16000;
  const length = Math.ceil(decoded.duration * SR);
  const off = new OfflineAudioContext(1, length, SR);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  return rendered.getChannelData(0).slice();
}

// WAV PCM de 16 bits, mono, a 16 kHz (como el audio de referencia): se lee tal cual, sin pasar por el remuestreo del
// navegador (que cambia de un navegador a otro), para que todos los equipos midan exactamente las mismas muestras.
function readPcm16k(buf) {
  const v = new DataView(buf);
  const tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (buf.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let fmt = null;
  for (let o = 12; o + 8 <= buf.byteLength;) {
    const id = tag(o), size = v.getUint32(o + 4, true), body = o + 8;
    if (id === 'fmt ') fmt = { format: v.getUint16(body, true), channels: v.getUint16(body + 2, true), rate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
    else if (id === 'data') {
      if (!fmt || fmt.format !== 1 || fmt.channels !== 1 || fmt.rate !== 16000 || fmt.bits !== 16) return null;
      const n = Math.min(size, buf.byteLength - body) >> 1;
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = v.getInt16(body + i * 2, true) / 32768;
      return out;
    }
    o = body + size + (size & 1);
  }
  return null;
}

async function loadReferenceAudio() {
  const res = await fetch(PRUEBAS[state.prueba].ref.archivo, { cache: 'no-store' });
  if (!res.ok) throw new Error('no se pudo cargar el audio de referencia');
  const buf = await res.arrayBuffer();
  return readPcm16k(buf) || decodeTo16k(buf);
}

// ---------- Ejecución ----------

let state = { shared: false, machine: null, audio: null, audioName: 'referencia', prueba: 'estandar', langs: ['en', 'es'], result: null, corrected: null,
  lcOk: false, lc: null, lcError: '',
  // Con su propio audio, la referencia es el texto correcto que la persona pegue (si no pega nada, no se puntúa).
  refSegments() { return this.audioName === 'referencia' ? PRUEBAS[this.prueba].ref.segments : referenceSegments($('referencia').value); } };
// Live Captions dentro del programa de Windows 11 (ver js/bench-lc.js).
const lc = new LcCapture();

function setStatus(text) { $('estado').textContent = text; }
function fileLabel(f) { return f.split('-').slice(1).join('-') || f; }

// Antes de medir se comprueba que ninguna otra pestaña de Interpreter Pro esté trabajando (js/engine-lock.js).
// Si la hay, se avisa y se puede medir de todos modos; el informe lo hace constar.
let lock = null;
function releaseLock() { if (lock) { lock.release(); lock = null; } }
async function begin() {
  $('empezar').disabled = true;
  $('ocupado').hidden = true;
  lock = await takeEngineLock(lock);
  if (!lock.busy) { state.shared = false; run(); return; }
  $('ocupado').hidden = false;
  $('empezar').disabled = false;
  setStatus('Hay otra pestaña de Interpreter Pro trabajando. Deténgala o ciérrela antes de medir.');
}

// Mientras se mide no se puede cambiar de audio ni de prueba: el informe usa los de la medición en curso.
function lockChoices(on) {
  $('elegir').disabled = on;
  for (const r of document.querySelectorAll('input[name=prueba]')) r.disabled = on;
}

async function run() {
  $('empezar').disabled = true;
  lockChoices(true);
  $('informe-caja').hidden = true;
  $('progreso').hidden = false;
  state.corrected = null;
  const bar = $('barra');
  bar.style.width = '0%';
  // En un equipo con tarjeta gráfica útil se mide también el perfil con corrección de Whisper (como en la app).
  const gpu = state.machine.webgpu === 'sí';

  const files = {};
  const onLoad = (m) => {
    if (m.type === 'progress') {
      files[m.file] = m;
      const loaded = Object.values(files).reduce((a, f) => a + (f.loaded || 0), 0);
      const total = Object.values(files).reduce((a, f) => a + (f.total || 0), 0);
      if (total) { bar.style.width = (loaded / total * 30).toFixed(0) + '%'; setStatus(`Descargando los modelos… ${(loaded / 1e6).toFixed(0)} de ${(total / 1e6).toFixed(0)} MB`); }
    } else if (m.type === 'status') setStatus(m.message);
  };
  const onProgress = (frac, partial) => {
    bar.style.width = (30 + frac * 70).toFixed(0) + '%';
    setStatus(`Midiendo en tiempo real (${Math.round(frac * 100)} % del audio). Mantenga esta pestaña a la vista y no use el equipo mientras tanto.`);
    $('parcial').textContent = partial.slice(-400);
  };
  const speech = state.audio;
  const segments = state.refSegments();
  // Música de fondo (opcional) mezclada con la voz, y reducción de ruido (opcional) del audio que reciben los modelos.
  const level = MUSIC_LEVELS[$('musica-nivel').value];
  const audio = state.music && level != null ? mixMusic(speech, state.music, level) : speech;
  state.mix = { music: state.music && level != null ? `${state.musicName}, ${$('musica-nivel').selectedOptions[0].textContent}` : '', clean: $('limpiar').checked };
  let feed = null;
  if (state.mix.clean) {
    setStatus('Aplicando la reducción de ruido al audio…');
    try { feed = await denoiseSamples(audio); }
    catch (err) { setStatus('No se pudo aplicar la reducción de ruido: ' + (err && err.message || err)); $('empezar').disabled = false; lockChoices(false); releaseLock(); return; }
  }
  state.segments = segments;
  state.lc = null; state.lcError = '';
  // Dentro del programa de Windows 11: Live Captions oye el mismo audio, a la vez.
  let withLc = state.lcOk && $('con-lc').checked;
  if (withLc) {
    setStatus('Abriendo las dos Live Captions de Windows (inglés y español)…');
    lc.reset();
    const err = await lc.start();
    if (err) { state.lcError = err; withLc = false; }
  }
  setStatus('Descargando y preparando los modelos…');
  // El búfer se usa durante la medición; se recarga al terminar para una segunda pasada.
  state.audio = null;
  // Ruta del audio (v1.4.3): con el audio de la prueba sonando, para ver por qué salida suena y qué oye Live Captions.
  state.route = null;
  const routeTimer = new Promise((r) => setTimeout(r, withLc ? 15000 : 0));
  const routeP = routeTimer.then(() => audioRoute({ settings: savedSettings(), bridge: lc.bridge, ms: withLc ? 2000 : 0 })).catch((e) => ({ lines: ['No se pudo comprobar: ' + (e && e.message || e)], warnings: [] }));
  try {
    state.result = await runLive({ audio, feed, segments, onLoad, onProgress, collectAudio: gpu && segments.length > 0, play: withLc, idlePause: $('pausa').checked });
    if (withLc) state.lc = lc.analyze({ start: state.result.start, krokoWords: state.result.krokoWords, segments });
  } catch (err) {
    if (withLc) lc.stop();
    releaseLock();
    setStatus('Error: ' + (err && err.message || err));
    $('empezar').disabled = false;
    lockChoices(false);
    state.audio = speech;
    return;
  }
  state.route = await routeP;
  if (withLc) lc.stop();
  bar.style.width = '100%';
  if (gpu && state.result.corr && state.result.corr.length) {
    try { await correctPass(state.result.corr); }
    catch (err) { state.corrected = { error: String(err && err.message || err) }; }
  }
  releaseLock();
  showReport();
}

// Perfil con tarjeta gráfica: Whisper large-v3-turbo vuelve a transcribir cada frase en la GPU y, mediante la misma
// decisión que la app (bench-choose), sustituye a Kroko cuando coincide. Devuelve el WER corregido y la velocidad.
async function correctPass(corr) {
  setStatus('Perfil con tarjeta gráfica: preparando Whisper large-v3-turbo (la primera vez descarga ~1,4 GB)…');
  const bar = $('barra');
  const asr = new Worker('js/asr-worker.js', { type: 'module' });
  const files = {};
  // Carga del modelo en la GPU.
  const ready = await new Promise((resolve, reject) => {
    asr.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') {
        files[m.file] = m;
        const loaded = Object.values(files).reduce((a, f) => a + (f.loaded || 0), 0);
        const total = Object.values(files).reduce((a, f) => a + (f.total || 0), 0);
        if (total) setStatus(`Perfil con tarjeta gráfica: descargando Whisper… ${(loaded / 1e6).toFixed(0)} de ${(total / 1e6).toFixed(0)} MB (solo la primera vez)`);
      } else if (m.type === 'status') { setStatus('Perfil con tarjeta gráfica: ' + m.message); }
      else if (m.type === 'ready') resolve(m);
      else if (m.type === 'error') reject(new Error(m.message + (m.download && m.download.message ? ' — ' + m.download.message : '')));
    };
    asr.onerror = (ev) => reject(new Error(ev.message || 'no se pudo iniciar Whisper'));
    const threads = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1));
    asr.postMessage({ type: 'load', modelKey: 'turbo', devicePref: 'webgpu', lang: 'auto', threads });
  });

  if (ready.device !== 'webgpu') {
    asr.terminate();
    state.corrected = { noGpu: true, warmMs: ready.warmMs };
    return;
  }

  // Transcribe cada frase (una a una, como la cola de la app) y recoge texto, idioma y tiempo.
  const whisper = new Map();
  const compute = [];
  for (let i = 0; i < corr.length; i++) {
    const ph = corr[i];
    setStatus(`Perfil con tarjeta gráfica: corrigiendo con Whisper… frase ${i + 1} de ${corr.length}`);
    bar.style.width = (i / corr.length * 100).toFixed(0) + '%';
    const hint = ph.hint && ph.hint.text && ph.hint.text.trim().split(/\s+/).length >= 3 ? ph.hint.lang : undefined;
    const audio = ph.audio instanceof Float32Array ? ph.audio : new Float32Array(ph.audio);
    const run = (msg) => new Promise((resolve, reject) => {
      asr.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'result' && m.segment === ph.id) resolve(m);
        else if (m.type === 'error' && m.segment === ph.id) reject(new Error(m.message));
      };
      asr.postMessage(msg, [msg.audio.buffer]);
    });
    // Frase con dos idiomas: como en la aplicación (v1.4.1), Whisper transcribe cada tramo con su idioma.
    const r = ph.pieces
      ? await run({ type: 'transcribe', kind: 'parts', segment: ph.id, audio: audio.slice(), pieces: ph.pieces })
      : await run({ type: 'transcribe', kind: 'final', segment: ph.id, audio, lang: 'auto', hint });
    whisper.set(ph.id, { text: r.text, lang: r.lang, parts: r.parts, split: !!ph.pieces });
    if (r.ms) compute.push(r.ms);
  }
  asr.terminate();

  const audioSecs = state.result.seconds || PRUEBAS[state.prueba].ref.segundos || 1;
  const chooser = makeChooser();
  const cw = correctedWer({ corr, chooser, whisper, segments: state.segments });
  // La misma corrección con la regla anterior (v1.4: Whisper solo si coincidía con Kroko, y se desactivaba si dejaba
  // de coincidir), para ver cuánto aporta el motor nuevo en este equipo.
  const legacy = correctedWer({ corr, chooser: makeChooser({ legacy: true }), whisper, segments: state.segments });
  const totalMs = compute.reduce((a, b) => a + b, 0);
  const sorted = compute.slice().sort((a, b) => a - b);
  state.corrected = {
    wer: cw.wer,
    legacy: legacy.wer,
    legacyOffs: legacy.offs,
    warmMs: ready.warmMs,
    slow: ready.warmMs > DEFERRED_GPU_MS,
    deferred: ready.warmMs > SLOW_GPU_MS && ready.warmMs <= DEFERRED_GPU_MS,
    parts: ready.warmParts || null,
    rtf: +(totalMs / 1000 / audioSecs).toFixed(3),
    phraseMsP50: sorted.length ? sorted[sorted.length >> 1] : null,
    phrases: corr.length,
  };
}

// Bloque del perfil con tarjeta gráfica (corrección con Whisper), solo si se midió.
function correctionBlock() {
  const c = state.corrected;
  if (!c) {
    return state.machine.webgpu === 'sí'
      ? '\nPRECISIÓN · CON tarjeta gráfica (Whisper): no se pudo medir en esta pasada.\n'
      : '\nPRECISIÓN · CON tarjeta gráfica (Whisper): este equipo no tiene tarjeta gráfica útil; la app usa solo Kroko.\n';
  }
  if (c.error) return `\nPRECISIÓN · CON tarjeta gráfica (Whisper): no se pudo medir (${c.error}).\n`;
  if (c.noGpu) return `\nPRECISIÓN · CON tarjeta gráfica (Whisper): Whisper no se ejecutó en la tarjeta gráfica (WebGPU no disponible en el proceso del modelo); la app usaría solo Kroko.\n`;
  const warm = c.warmMs != null ? (c.warmMs / 1000).toFixed(1).replace('.', ',') + ' s' : '—';
  const nota = c.slow
    ? `  NOTA: la tarjeta gráfica tardó ${warm} en una frase de prueba (más de 8 s), así que en uso real la app NO la usaría; estas cifras son solo de referencia.`
    : c.deferred ? `  NOTA: la tarjeta gráfica tardó ${warm} en una frase de prueba (entre 1,5 y 8 s): en uso real corrige en modo diferido (la frase de Kroko se ve al momento y Whisper la corrige en su sitio unos segundos después).`
    : '';
  const before = c.legacy ? `  Con la regla anterior (v1.4, Whisper solo si coincidía con Kroko${c.legacyOffs ? `; se habría desactivado ${c.legacyOffs > 1 ? 'dos veces' : 'una vez'}` : ''}): global ${pct(c.legacy.global.rate)} · inglés ${pct(c.legacy.en.rate)} · español ${pct(c.legacy.es.rate)}.\n` : '';
  return `
PRECISIÓN · CON tarjeta gráfica (Kroko en vivo + corrección de Whisper large-v3-turbo)
  Global:  ${pct(c.wer.global.rate)}  (${c.wer.global.dist} errores en ${c.wer.global.refWords} palabras)
  Inglés:  ${pct(c.wer.en.rate)}
  Español: ${pct(c.wer.es.rate)}
  Velocidad de Whisper: factor de tiempo real ${num(c.rtf)}, prueba inicial de la tarjeta gráfica ${warm}${c.parts ? ` (${Object.entries(c.parts).map(([k, v]) => `${k} ${(v / 1000).toFixed(2).replace('.', ',')}`).join(' · ')} s)` : ''}
${before}${nota ? nota + '\n' : ''}`;
}

// Bloque de Live Captions (solo dentro del programa de Windows 11).
function lcBlock() {
  if (!state.lcOk) return `
LIVE CAPTIONS: se mide abriendo esta prueba desde el programa de Interpreter Pro para Windows 11 (Ajustes › Opciones
  avanzadas › Prueba de precisión y velocidad); allí Live Captions oye el mismo audio a la vez que el motor.
`;
  if (state.lcError) return `\nLIVE CAPTIONS: no se pudo medir (${state.lcError}).\n`;
  if (!state.lc) return `\nLIVE CAPTIONS: no se midió en esta pasada (casilla desmarcada).\n`;
  const c = state.lc;
  if (!c.words) return `
LIVE CAPTIONS: no escribió nada. Live Captions oye la salida de sonido predeterminada de Windows: compruebe que el
  volumen está activo y que el audio de la prueba suena por esos altavoces o auriculares.
`;
  const prec = c.wer ? `  Error global:  ${pct(c.wer.global.rate)}  (${c.wer.global.dist} errores en ${c.wer.global.refWords} palabras; cada instancia puntuada en su idioma)
  Inglés:  ${c.wer.en ? pct(c.wer.en.rate) : '—'}
  Español: ${c.wer.es ? pct(c.wer.es.rate) : '—'}
` : '  Precisión: pegue el texto correcto de su audio para medirla.\n';
  return `
LIVE CAPTIONS (dos a la vez, inglés y español, sobre el MISMO audio y al mismo tiempo)
${prec}  Retraso del texto: ${secs(c.latency.p50)} (p90 ${secs(c.latency.p90)})  — desde que se dice cada palabra hasta que aparece en pantalla, con el mismo
  reloj que el texto en vivo de Interpreter Pro (${c.latency.n} palabras emparejadas)
  (Cada instancia se puntúa sobre las frases de su idioma; lo que escribe mientras se habla el otro idioma cuenta como
   palabras de más, igual que en la prueba del programa «Prueba de Live Captions».)
`;
}

// Corte de idioma experimental (SPLIT_TURN en js/kroko.js): las mismas frases de Kroko repartidas por idioma con el
// corte por cambio de idioma, con varios márgenes (la aplicación usa SPLIT_TURN). No cambia lo que hace la aplicación.
function turnBlock() {
  const t = state.result.turn;
  if (!t || !t.base) return '';
  const row = (name, w) => `  ${name.padEnd(36)} global ${pct(w.global.rate)} · inglés ${pct(w.en.rate)} · español ${pct(w.es.rate)}`;
  return `
CORTE DE IDIOMA POR CAMBIO DE IDIOMA (mismas frases de Kroko; solo cambia dónde se corta entre inglés y español)
${row('Sin corte por cambio de idioma:', t.base)}
${t.variants.map((v) => row(`Margen ${num(v.margin)}${v.margin === SPLIT_TURN ? ' (el de la app)' : ''}:`, v.wer)).join('\n')}
  (Pulse «Descargar datos del corte de idioma» y adjunte ese archivo en el chat para afinarlo con su audio.)
`;
}

// Ajustes de la aplicación (los de la página principal, en este mismo navegador o programa).
function savedSettings() { try { return JSON.parse(localStorage.getItem('ip.settings.v1') || '{}'); } catch (e) { return {}; } }
// Bloque «Ruta del audio» del informe.
function routeBlock() {
  const r = state.route;
  const note = ($('ruta') && $('ruta').value || '').trim();
  try { localStorage.setItem('ip.prueba.ruta', note); } catch (e) { /* sin almacenamiento */ }
  if (!r) return '';
  return `
RUTA DEL AUDIO (Ajustes de Interpreter Pro y dispositivos de Windows${r.info ? '; volumen medido con el audio de la prueba sonando' : ''})
${note ? `  Según usted: ${note}\n` : ''}${r.lines.map((l) => '  ' + l).join('\n')}
${r.warnings.map((w) => '  AVISO: ' + w).join('\n')}${r.warnings.length ? '\n' : ''}`;
}

// Resumen comparativo al principio del informe.
function summaryBlock() {
  const r = state.result, c = state.lc, g = state.corrected;
  const rows = [];
  const p = (w) => (w ? pct(w.global.rate) : 'sin texto correcto');
  rows.push(`  Interpreter Pro (Kroko, sin tarjeta gráfica): error ${p(r.wer)} · texto en vivo ${secs(r.screenLat.p50)} (en pantalla)`);
  if (g && g.wer) rows.push(`  Interpreter Pro con tarjeta gráfica (Whisper): error ${pct(g.wer.global.rate)} · texto en vivo igual que Kroko`);
  if (c && c.words) {
    rows.push(`  Live Captions (dos a la vez):                 error ${c.wer ? pct(c.wer.global.rate) : 'sin texto correcto'} · texto en vivo ${secs(c.latency.p50)}`);
    const best = g && g.wer && !g.slow ? g.wer : r.wer;
    rows.push(`  Modo híbrido del programa: texto en vivo de Live Captions (${secs(c.latency.p50)}) y frase definitiva de Interpreter Pro (${best ? pct(best.global.rate) : 'sin texto correcto'})`);
  }
  return 'RESUMEN (menos es mejor en las dos cifras)\n' + rows.join('\n') + '\n';
}

function showReport() {
  $('progreso').hidden = true;
  const r = state.result, m = state.machine;
  const x = r.rtf.max;
  const cpuNote = x < 0.5 ? 'va sobrado'
    : x < 0.8 ? 'va justo: con otros programas abiertos el texto puede retrasarse'
    : x < 1 ? 'al límite: el texto se retrasa a ratos'
    : 'el equipo NO da abasto: el texto se va retrasando';
  const texto = (r.lines || []).map((l) => `  [${(l.lang || '?').toUpperCase()}] ${l.text}`).join('\n');
  const own = state.audioName !== 'referencia';
  const prec = r.wer ? `PRECISIÓN · SIN tarjeta gráfica (Kroko en la CPU — tasa de error de palabra, menos es mejor)
  Global:  ${pct(r.wer.global.rate)}  (${r.wer.global.dist} errores en ${r.wer.global.refWords} palabras)
  Inglés:  ${pct(r.wer.en.rate)}
  Español: ${pct(r.wer.es.rate)}
  (La cifra global cuenta las palabras sin mirar el idioma; las de inglés y español exigen además que cada frase
   quede en su idioma, así que pueden ser mayores que la global si alguna frase se asignó al idioma equivocado.)
` : `PRECISIÓN: no se midió porque no se pegó el texto correcto del audio. Péguelo en la casilla «Texto correcto» y
  repita la prueba para comparar la precisión.
`;
  const lcText = state.lc && state.lc.words ? `
TEXTO DE LIVE CAPTIONS
  [EN] ${state.lc.lang.en.text}
  [ES] ${state.lc.lang.es.text}
` : '';
  const report =
`===== Interpreter Pro · prueba de precisión y velocidad =====
Fecha: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}
Equipo: ${m.so}, ${m.navegador}, ${m.nucleos} procesadores lógicos, memoria ${m.memoria}
Tarjeta gráfica útil (WebGPU): ${m.webgpu}${m.adaptador ? ' — ' + m.adaptador : ''}
Prueba: ${own ? `audio propio (${state.audioName}, ${num(r.seconds)} s)${r.wer ? `, puntuado con el texto correcto pegado (${state.segments.length} tramos: ${state.segments.filter((x) => x.lang === 'en').length} en inglés, ${state.segments.filter((x) => x.lang === 'es').length} en español)` : ', sin texto correcto'}` : PRUEBAS[state.prueba].nombre}
Motor web medido: Kroko inglés + español (texto en vivo), en la CPU
Música de fondo: ${state.mix && state.mix.music ? state.mix.music : 'no'} · Reducción de ruido (RNNoise) antes de transcribir: ${state.mix && state.mix.clean ? 'sí' : 'no'}${own && state.mix && state.mix.music ? '\n  AVISO: la música se mezcló también con su propio audio. Si la canción tiene letra, los dos motores la\n  transcriben y esas palabras cuentan como errores (palabras de más). Para medir su audio tal como es, elija\n  «sin música» y repita la prueba.' : ''}\nVersión de la prueba: 9 (audio leído sin remuestrear; corte de idioma por silencio de un modelo: ${SPLIT_SILENCE ? String(SPLIT_SILENCE).replace('.', ',') + ' s' : 'no'}; por cambio de idioma: ${SPLIT_TURN ? 'margen ' + String(SPLIT_TURN).replace('.', ',') : 'no'}; Live Captions a la vez dentro del programa)

${summaryBlock()}
${prec}
VELOCIDAD DEL TEXTO EN VIVO (Kroko en la CPU, igual que la aplicación: dos modelos en paralelo, audio al ritmo real)
  Retraso del texto en vivo: ${secs(r.engineLat.p50)} (p90 ${secs(r.engineLat.p90)})  — desde que se dice cada palabra hasta que el motor la entrega
  Retraso visible en pantalla: ${secs(r.screenLat.p50)} (p90 ${secs(r.screenLat.p90)})  — estimado, con el efecto palabra a palabra de los subtítulos
  Frase definitiva: ${secs(r.finalLat.p50)} (p90 ${secs(r.finalLat.p90)}) después de terminar la frase
  Carga de la CPU (factor de tiempo real de cada modelo; por debajo de 1 sigue el habla): inglés ${num(r.rtf.en)}, español ${num(r.rtf.es)}  (${cpuNote})
  Hilos: inglés ${(r.threads || {}).en || 1}, español ${(r.threads || {}).es || 1}
  Pausa en silencios largos: ${r.idlePause && r.idlePause.on ? `activada (${r.idlePause.pauses} pausas, ${pct(r.idlePause.saved)} del audio sin procesar)` : 'desactivada'}
${state.shared ? '  AVISO: durante la medición había otra pestaña de Interpreter Pro trabajando. El retraso y la carga de la CPU\n  no son fiables; repita la prueba con esa pestaña detenida o cerrada.\n' : ''}${r.maxLag > 4 ? `  AVISO: en algún momento el motor llegó a ir ${secs(r.maxLag)} por detrás del audio.\n` : ''}${r.incomplete ? '  AVISO: el motor no llegó a terminar el audio; falta texto del final y la precisión sale peor de lo real.\n' : ''}${r.wer ? correctionBlock() : ''}${turnBlock()}${lcBlock()}${routeBlock()}
TEXTO RECONOCIDO POR INTERPRETER PRO (frases definitivas, con el idioma asignado)
${texto}
${lcText}=================================================`;
  $('informe').value = report;
  $('informe-caja').hidden = false;
  $('empezar').disabled = false;
  lockChoices(false);
  if (own) state.audio = state.ownAudio;
  else loadReferenceAudio().then((a) => { state.audio = a; }).catch(() => {});
}

// ---------- Arranque ----------

(async function init() {
  setStatus('Detectando el equipo…');
  state.machine = await machineInfo();
  $('equipo').textContent = `${state.machine.so} · ${state.machine.navegador} · ${state.machine.nucleos} núcleos · WebGPU: ${state.machine.webgpu}${state.machine.adaptador ? ' (' + state.machine.adaptador + ')' : ''}`;
  $('elegir').disabled = false;
  // Dentro del programa de Windows 11 se mide también Live Captions.
  lc.available().then((ok) => { state.lcOk = ok; $('lc-caja').hidden = !ok; $('lc-fuera').hidden = ok; });
  try { state.audio = await loadReferenceAudio(); $('empezar').disabled = false; setStatus('Listo. Pulse «Empezar la prueba».'); }
  catch (e) { setStatus('No se pudo cargar el audio de referencia. Puede usar su propio audio: ' + e.message); }

  $('empezar').onclick = () => { if (state.audio) begin(); };
  try { $('ruta').value = localStorage.getItem('ip.prueba.ruta') || ''; } catch (e) { /* sin almacenamiento */ }
  $('ocupado-seguir').onclick = () => { $('ocupado').hidden = true; state.shared = true; if (state.audio) run(); else releaseLock(); };
  $('ocupado-cancelar').onclick = () => { $('ocupado').hidden = true; releaseLock(); setStatus('Listo. Pulse «Empezar la prueba».'); };
  for (const r of document.querySelectorAll('input[name=prueba]')) r.onchange = async () => {
    if (!r.checked) return;
    state.prueba = r.value; state.audioName = 'referencia'; state.audio = null; $('propio').hidden = true;
    $('empezar').disabled = true; setStatus('Cargando el audio de la prueba…');
    try { state.audio = await loadReferenceAudio(); $('empezar').disabled = false; setStatus('Listo. Pulse «Empezar la prueba».'); }
    catch (e) { setStatus('No se pudo cargar el audio de la prueba: ' + e.message); }
  };
  $('elegir').onclick = () => $('archivo').click();
  $('elegir-musica').onclick = () => $('archivo-musica').click();
  $('archivo-musica').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    $('musica-nombre').textContent = 'Cargando…';
    try {
      state.music = await decodeTo16k(await f.arrayBuffer());
      state.musicName = f.name;
      $('musica-nombre').textContent = `${f.name} (${Math.round(state.music.length / 16000)} s)`;
      if ($('musica-nivel').value === 'no') $('musica-nivel').value = 'media';
    } catch (err) { state.music = null; $('musica-nombre').textContent = 'No se pudo leer la música: ' + err.message; }
  };
  $('archivo').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    setStatus('Cargando su audio…');
    try {
      const fb = await f.arrayBuffer();
      state.audio = readPcm16k(fb) || await decodeTo16k(fb);
      state.ownAudio = state.audio; state.audioName = f.name;
      $('propio').hidden = false;
      $('empezar').disabled = false;
      setStatus(`Audio propio cargado: ${f.name} (${Math.round(state.audio.length / 16000)} s). Si tiene el texto correcto, péguelo abajo para medir la precisión; después pulse «Empezar la prueba».${state.music && MUSIC_LEVELS[$('musica-nivel').value] != null ? ' Atención: la música de fondo elegida también se mezclará con su audio; para medirlo tal como es, elija «sin música».' : ''}`);
    }
    catch (err) { setStatus('No se pudo leer el audio: ' + err.message); }
  };
  $('copiar').onclick = async () => { try { await navigator.clipboard.writeText($('informe').value); $('copiar').textContent = 'Copiado'; setTimeout(() => $('copiar').textContent = 'Copiar el informe', 1500); } catch (e) { $('informe').select(); } };
  // Piezas de Kroko de cada frase (texto, momento y seguridad de cada trozo de palabra de los dos modelos), sin audio:
  // con ellas se prueba el reparto por idioma fuera del navegador (bench/streaming/relang.mjs) sin volver a pasar el audio.
  $('descargar-piezas').onclick = () => {
    const r = state.result;
    if (!r || !r.pieces) return;
    const data = { name: state.audioName, seconds: r.seconds, phrases: r.pieces.map((p) => ({ end: p.end, en: p.en, es: p.es })) };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `InterpreterPro-corte-idioma-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  $('descargar').onclick = () => {
    const blob = new Blob([$('informe').value], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `InterpreterPro-precision-${state.lc ? 'y-live-captions-' : 'web-'}${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
  };
})();

// Enviar el informe por correo a la dirección del proyecto (js/report-mail.js).
mountReportMail(document.getElementById('correo'), () => ({
  subject: `Interpreter Pro: informe de la prueba de precisión (${new Date().toISOString().slice(0, 10)})`,
  text: document.getElementById('informe').value,
  file: `InterpreterPro-precision-${state.lc ? 'y-live-captions-' : 'web-'}${new Date().toISOString().slice(0, 10)}.txt`,
}));
