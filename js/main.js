import { AudioCapture, Segmenter, DISPLAY, loopbackRank, isCable, requestDisplayAudio } from './audio.js';
import { shareKind, renderShareGuide, shareErrorText, shareErrorStep } from './share-guide.js';
import { Transcript } from './transcript.js';
import { CaptionsView } from './captions-view.js';
import { Recording, purgeOlderThan } from './sessions.js';
import { initRecordingsUI } from './recordings-ui.js';
import { DualStream } from './kroko.js';

const $ = (id) => document.getElementById(id);

// ---------- Ajustes ----------
const DEFAULTS = {
  source: 'mic', micDeviceId: '', denoise: true, sysDeviceId: '', lang: 'auto', engine: 'kroko', settingsVersion: 0, mModel: 'base', model: 'base', device: 'auto', live: true,
  floatCompact: true,
  fontSize: 28, lineHeight: 1.35, fontFamily: 'system-ui, "Segoe UI", Roboto, Arial, sans-serif', bold: false,
  theme: 'dark', textColor: '#ffffff', bgColor: '#101418', bgOpacity: 88, showLangTags: true, showTimes: false,
  winWidth: 720, winHeight: 260, historyMode: 'auto', recDays: 0,
  // Ayuda inicial: ya se eligió qué subtitular, y ya se compartió el sonido del equipo correctamente alguna vez.
  onboarded: false, shareOk: false,
};
const SKEY = 'ip.settings.v1';
let recording = null; // grabación en curso (modo Manual)
let lastRecording = null; // la última, que aún recibe la frase final tras Detener
// Corte de frases único (decisión del usuario, diciembre de 2026): «Respuesta inmediata».
// Sensibilidad 6 (1-10), cierre con 400 ms de pausa a partir de 1,5 s, pausa larga de 0,9 s y máximo de 6 s.
// Se probaron también frases de 4-15 s: algo más precisas (21 % frente a 23 % en llamadas reales), pero el texto
// tardaba el doble en aparecer, sobre todo en el Zenbook.
const SEGMENTATION = { sensitivity: 6, silenceMs: 400, minSeconds: 1.5, longPauseMs: 900, maxSeconds: 6 };
// Combinaciones de colores probadas para leer bien a cualquier distancia.
const THEMES = {
  dark: { textColor: '#ffffff', bgColor: '#101418' },
  yellow: { textColor: '#ffd84d', bgColor: '#000000' },
  light: { textColor: '#111418', bgColor: '#f6f6f1' },
};
// Teléfonos y tabletas: no hay ventanas flotantes ni audio del sistema, solo el micrófono.
const MOBILE = !!((navigator.userAgentData && navigator.userAgentData.mobile)
  || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
document.body.dataset.mobile = String(MOBILE);
let settings = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(SKEY) || '{}');
  settings = { ...DEFAULTS, ...saved };
  // Moonshine es el motor principal desde diciembre de 2026: los ajustes antiguos (sin motor) pasan a Moonshine.
  if (!saved.engine) settings.engine = 'moonshine';
  // Versión 3: el modo "Rápido y preciso" (Moonshine + Whisper) se elige solo si hay tarjeta gráfica (ver chooseDefaultEngine).
  // Versión 4: la ventana discreta (sin barra fija) pasa a ser la predeterminada.
  if ((saved.settingsVersion || 0) < 4) settings.floatCompact = true;
  // Versión 6: «Máxima velocidad» (Moonshine) pasó a ser el predeterminado en todos los equipos.
  if ((saved.settingsVersion || 0) < 6) {
    settings.engine = 'moonshine';
    settings.settingsVersion = 6;
  }
  // Versión 7: con la llamada real del usuario, Parakeet v3 cometió casi la mitad de errores que Moonshine.
  // Pasa a ser el motor predeterminado. (El modo de frases ya no se guarda: es fijo, ver SEGMENTATION.)
  if ((saved.settingsVersion || 0) < 7) {
    settings.engine = 'parakeet';
    settings.settingsVersion = 7;
  }
  // Se descartan los ajustes de versiones anteriores que ya no existen (transparencia, etc.).
  for (const k of Object.keys(settings)) if (!(k in DEFAULTS)) delete settings[k];
} catch (e) { /* sin almacenamiento */ }
const saveSettings = () => {
  try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch (e) { /* */ }
};
saveSettings();
// Configuración calibrada (decisión del usuario), sin selector de modelos: Kroko en streaming en el ordenador
// (texto mientras se habla; inglés y español a la vez) y Moonshine base en el teléfono.
// Para pruebas, abrir la página con ?pruebas muestra de nuevo los selectores de motor y modelo.
const TEST_MODE = new URLSearchParams(location.search).has('pruebas');
document.body.dataset.test = String(TEST_MODE);
if (!TEST_MODE) { settings.engine = MOBILE ? 'moonshine' : 'kroko'; settings.mModel = 'base'; saveSettings(); }
// Tarjeta gráfica útil para Whisper: WebGPU con un adaptador real (no emulado por la CPU) y respuesta en 3 s.
// Equipos como el Zenbook UX32 (GeForce GT 620M, Windows 7, Chrome 109) no tienen WebGPU: nunca se intenta.
const LOW_MEMORY = !!(navigator.deviceMemory && navigator.deviceMemory <= 4);
let gpuCheck = null;
function capableGpu() {
  if (!gpuCheck) {
    gpuCheck = (async () => {
      if (MOBILE || LOW_MEMORY || !navigator.gpu) return false;
      try {
        const a = await Promise.race([navigator.gpu.requestAdapter(), new Promise((r) => setTimeout(() => r(null), 3000))]);
        return !!a && !(a.isFallbackAdapter || (a.info && a.info.isFallbackAdapter));
      } catch (e) { return false; }
    })();
  }
  return gpuCheck;
}
if (MOBILE || LOW_MEMORY) {
  // En el teléfono, o con 4 GB de memoria o menos, el modelo de 1 GB no cabe junto con los dos motores.
  // En el teléfono además solo existe el micrófono.
  if (MOBILE) settings.source = 'mic';
  if (settings.model === 'turbo') settings.model = 'base';
  const turbo = document.querySelector('select[data-setting="model"] option[value="turbo"]');
  if (turbo) turbo.remove();
}

const transcript = new Transcript();
const views = new Set();
const pageView = new CaptionsView($('page-captions'), transcript, settings);
views.add(pageView);

function showSetting(key) {
  const v = settings[key];
  for (const box of document.querySelectorAll(`[data-choice="${key}"]`)) {
    for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.value === String(v)));
  }
  if (key === 'source') {
    for (const el of document.querySelectorAll('[data-when-source]')) el.hidden = !el.dataset.whenSource.split(' ').includes(v);
  }
  if (key === 'historyMode') {
    for (const el of document.querySelectorAll('[data-when-history]')) el.hidden = el.dataset.whenHistory !== v;
    showStartLabels();
  }
  for (const el of document.querySelectorAll(`[data-setting="${key}"]`)) {
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  }
  const out = document.querySelector(`[data-out="${key}"]`);
  if (out) out.textContent = v;
}

function setSetting(key, val) {
  settings[key] = val;
  showSetting(key);
  saveSettings();
  onSettingChanged(key);
}

function bindSettings() {
  // Botones de opción (los ajustes sencillos).
  for (const box of document.querySelectorAll('[data-choice]')) {
    const key = box.dataset.choice;
    box.setAttribute('role', 'group');
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-value]');
      if (!b || b.disabled) return;
      const t = typeof DEFAULTS[key];
      const val = t === 'number' ? Number(b.dataset.value) : t === 'boolean' ? b.dataset.value === 'true' : b.dataset.value;
      setSetting(key, val);
    });
  }
  for (const el of document.querySelectorAll('[data-setting]')) {
    const key = el.dataset.setting;
    el.addEventListener('input', () => {
      let val = el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'range' || el.type === 'number') val = Number(val);
      settings[key] = val;
      showSetting(key);
      saveSettings();
      onSettingChanged(key);
    });
  }
  for (const key of Object.keys(DEFAULTS)) showSetting(key);
  showEngine();
}

function showEngine() {
  for (const el of document.querySelectorAll('[data-when-engine]')) el.hidden = !el.dataset.whenEngine.split(' ').includes(settings.engine);
}

function onSettingChanged(key) {
  views.forEach((v) => v.applySettings(settings));
  applyFloatLook();
  if (['engine', 'mModel', 'model', 'device', 'lang'].includes(key)) asr.markStale();
  if (key === 'theme' && THEMES[settings.theme]) {
    Object.assign(settings, THEMES[settings.theme]);
    saveSettings();
    views.forEach((v) => v.applySettings(settings));
    applyFloatLook();
  }
  if (key === 'engine') {
    showEngine();
    // "Rápido y preciso" en un PC con tarjeta gráfica usa el Whisper más preciso (large-v3-turbo).
    if (settings.engine === 'hybrid' && settings.model !== 'turbo') {
      capableGpu().then((ok) => { if (ok && settings.engine === 'hybrid') setSetting('model', 'turbo'); });
    }
  }
  if (key === 'model' && settings.model === 'turbo') $('turbo-hint').hidden = true;
  if ((key === 'winWidth' || key === 'winHeight') && floating && floating.win && floating.win.resizeTo) {
    try { floating.win.resizeTo(settings.winWidth, settings.winHeight); } catch (e) { /* algunos navegadores no lo permiten */ }
  }
  if (['source', 'micDeviceId', 'sysDeviceId'].includes(key)) { showSysChoice(); syncToggle(); }
  if (key === 'historyMode') { syncToggle(); if (!running) setStatus(readyText()); recUI.refresh(); }
  if (key === 'recDays') purgeOlderThan(Number(settings.recDays)).then((n) => n && recUI.refresh());
  if (key === 'source' && running) setStatus('La nueva fuente de audio se aplicará la próxima vez que se inicie.');
}

// ---------- Estado y medidores ----------
function setStatus(msg, kind = '') {
  const s = $('status');
  if (recording && kind === 'on') msg = `● Grabando · ${msg}`;
  s.textContent = msg;
  s.dataset.kind = kind;
  if (floating) floating.status.textContent = msg;
}

function renderMeters(levels, active) {
  const targets = [document];
  if (floating && floating.doc !== document) targets.push(floating.doc);
  for (const d of targets) {
    for (const kind of ['mic', 'system']) for (const box of d.querySelectorAll(`[data-meter="${kind}"]`)) {
      const on = active && kind in levels;
      box.dataset.on = on ? 'true' : 'false';
      box.style.setProperty('--lvl', on ? levels[kind].toFixed(3) : '0');
      box.title = on ? (kind === 'mic' ? 'Capturando el micrófono' : 'Capturando el audio del sistema') : 'Inactivo';
    }
  }
}

// ---------- Motor de reconocimiento ----------
// Cada motor vive en su propio Web Worker. Con "Rápido y preciso" hay dos: Moonshine escribe el texto
// provisional al instante y Whisper vuelve a transcribir cada frase al cerrarla, con más precisión.
const downloads = {}; // progreso de descarga de todos los motores
const engineInfo = {};

// Mensajes de progreso de la descarga y de estado, comunes a todos los motores. Devuelve true si lo atendió.
function loadMessage(kind, m) {
  if (m.type === 'progress') {
    if (m.file) downloads[kind + m.file] = { loaded: m.loaded, total: m.total };
    const all = Object.values(downloads);
    const loaded = all.reduce((x, f) => x + f.loaded, 0);
    const total = all.reduce((x, f) => x + f.total, 0);
    setStatus(`Descargando los modelos: ${mb(loaded)} de ${mb(total)}. Esta descarga solo se realiza la primera vez.`, 'busy');
    $('progress').hidden = false;
    $('progress').value = total ? loaded / total : 0;
    return true;
  }
  if (m.type === 'status') { setStatus(m.message, 'busy'); return true; }
  if (m.type === 'warn') { showNote(m.message); return true; }
  return false;
}

// Error al cargar un motor. Si la causa fue la descarga (conexión cortada tras varios intentos, ver download.js),
// lleva download = { file, host, reason } para explicarlo con claridad.
function loadError(m) {
  const e = new Error(m.message);
  if (m.download) e.download = { file: m.file || '', host: m.host || '', reason: m.reason || m.message };
  // Otros fallos de red sin más datos («Failed to fetch» en Chrome y Edge, «NetworkError» en Firefox,
  // «Load failed» en Safari) también son de descarga.
  else if (/failed to fetch|network ?error|load failed/i.test(m.message || '')) e.download = { file: '', host: '', reason: 'la conexión se interrumpió' };
  return e;
}
// «(archivo encoder_model_fp16.onnx de huggingface.co)», si se conoce.
const fileNote = (d) => (d.file ? ` (archivo ${d.file}${d.host ? ` de ${d.host}` : ''})` : '');

// Con más de estos segundos de audio esperando, las frases finales se transcriben en modo ligero.
const LIGHT_BACKLOG = 2;
class Engine {
  constructor(kind) { this.kind = kind; this.worker = null; this.ready = false; this.loading = null; this.loadedKey = ''; this.busy = false; this.queue = []; }
  key() {
    if (this.kind === 'parakeet') return 'parakeet';
    return this.kind === 'whisper'
      ? `whisper|${settings.model}|${settings.device}`
      // Moonshine carga siempre los dos idiomas (inglés y español en paralelo).
      : `moonshine|${settings.mModel}`;
  }
  stale() { return this.loadedKey && this.loadedKey !== this.key(); }
  stop() { if (this.worker) this.worker.terminate(); this.worker = null; this.ready = false; this.loading = null; this.loadedKey = ''; }
  load() {
    const key = this.key();
    if (this.ready && this.loadedKey === key) return Promise.resolve();
    if (this.loading && this.loadingKey === key) return this.loading;
    if (this.worker) this.worker.terminate();
    this.ready = false; this.busy = false; this.queue = [];
    const file = { whisper: './asr-worker.js', moonshine: './moonshine-worker.js', parakeet: './parakeet-worker.js' }[this.kind];
    this.worker = new Worker(new URL(file, import.meta.url), { type: 'module' });
    this.loadingKey = key;
    this.loading = new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const m = e.data;
        if (loadMessage(this.kind, m)) return;
        if (m.type === 'ready') {
          this.ready = true; this.loadedKey = key; this.loading = null; this.device = m.device;
          engineInfo[this.kind] = `${labelOf(m.model)} en ${m.device === 'webgpu' ? 'GPU' : 'CPU'}${m.threads > 1 ? ` (${m.threads} hilos)` : ''}`;
          resolve();
        } else if (m.type === 'error' && !this.ready) {
          // Error al cargar (por ejemplo, sin memoria suficiente para el modelo).
          this.loading = null; this.worker.terminate(); this.worker = null;
          reject(loadError(m));
        } else if (m.type === 'result' || m.type === 'error') {
          this.busy = false; this.busyFinal = 0;
          if (m.type === 'result' && m.seconds > 1) this.rtf = this.rtf == null ? m.ms / 1000 / m.seconds : 0.7 * this.rtf + 0.3 * (m.ms / 1000 / m.seconds);
          if (m.type === 'error') {
            console.error(m.message);
            if (!(this.kind === 'whisper' && pairs.has(m.segment))) showNote('Error de transcripción: ' + m.message);
            if (m.kind === 'final') onResult({ ...m, type: 'result', text: '', lang: '', failed: true }, this.kind);
          } else onResult(m, this.kind);
          this.pump();
        }
      };
      this.worker.onerror = (e) => { if (this.ready) return; this.loading = null; reject(new Error(e.message || 'No se pudo iniciar el motor de reconocimiento.')); };
    });
    this.worker.postMessage({
      type: 'load', lang: settings.lang, devicePref: settings.device,
      // Deja un núcleo libre para el audio y la página; más de 8 hilos apenas acelera.
      threads: Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)),
      modelKey: this.kind === 'whisper' ? settings.model : settings.mModel,
    });
    return this.loading;
  }
  // Las frases cerradas tienen prioridad; la línea en vivo solo se calcula si no hay nada pendiente.
  submitFinal(seg, audio, hint) {
    this.queue = this.queue.filter((j) => !(j.kind === 'live' && j.segment === seg.id));
    // Si ya hay frases esperando (el motor va más lento que el habla, como en un teléfono), esta se transcribe
    // en modo ligero para que la cola no crezca y el texto siga llegando en tiempo real.
    const light = this.backlog() > LIGHT_BACKLOG || (this.rtf != null && this.rtf > 0.6);
    this.queue.push({ kind: 'final', segment: seg.id, audio, hint, light });
    this.pump();
  }
  // Segundos de audio de frases finales que esperan o se están procesando.
  backlog() {
    return this.queue.reduce((t, j) => t + (j.kind === 'final' ? j.audio.length / 16000 : 0), 0) + (this.busyFinal || 0);
  }
  submitLive(seg, audio) {
    if (!this.ready || this.busy || this.queue.length) return false;
    this.queue.push({ kind: 'live', segment: seg.id, audio });
    this.pump();
    return true;
  }
  pump() {
    if (!this.ready || this.busy || !this.queue.length) return;
    const job = this.queue.shift();
    this.busy = true;
    this.busyFinal = job.kind === 'final' ? job.audio.length / 16000 : 0;
    // Una frase que ya esperaba en la cola pasa a modo ligero si la cola sigue llena.
    const light = job.light || (job.kind === 'final' && this.backlog() - this.busyFinal > LIGHT_BACKLOG);
    this.worker.postMessage({ type: 'transcribe', kind: job.kind, segment: job.segment, audio: job.audio, lang: settings.lang, hint: job.hint, light }, [job.audio.buffer]);
  }
}

// Kroko: dos modelos en streaming (inglés y español), cada uno en su Web Worker, que reciben el audio sin cortes.
// El texto aparece mientras se habla (bloques de 1,28 s). Al cerrarse cada frase (detector de voz), su texto se da
// por definitivo cuando los dos modelos ya procesaron el audio hasta un poco después del final, y se elige el
// idioma con lo que escribió cada modelo (ver js/kroko.js). Es el motor de los ordenadores sin tarjeta gráfica.
class StreamEngine {
  constructor() { this.kind = 'kroko'; this.workers = {}; this.ready = false; this.loading = null; this.loadedKey = ''; this.dual = null; this.synced = {}; }
  key() { return 'kroko'; }
  stale() { return false; }
  stop() {
    for (const w of Object.values(this.workers)) w.terminate();
    this.workers = {}; this.ready = false; this.loading = null; this.loadedKey = ''; this.dual = null;
  }
  load() {
    if (this.ready) return Promise.resolve();
    if (this.loading) return this.loading;
    this.loading = Promise.all(['en', 'es'].map((lang) => new Promise((resolve, reject) => {
      const w = new Worker(new URL('./kroko-worker.js', import.meta.url), { type: 'module' });
      this.workers[lang] = w;
      w.onmessage = (e) => {
        const m = e.data;
        if (loadMessage(this.kind, m)) return;
        if (m.type === 'ready') { resolve(); return; }
        if (m.type === 'error' && !this.ready) { reject(loadError(m)); return; }
        if (m.type === 'error') { console.error(m.message); showNote('Error de transcripción: ' + m.message); return; }
        if (m.type === 'tokens') this.onTokens(m);
      };
      w.onerror = (e) => { if (!this.ready) reject(new Error(e.message || 'No se pudo iniciar el motor de reconocimiento.')); };
      w.postMessage({ type: 'load', lang });
    }))).then(() => {
      this.ready = true; this.loadedKey = 'kroko'; this.loading = null; this.device = 'wasm';
      engineInfo.kroko = 'Kroko (inglés y español en vivo) en CPU';
    }, (err) => { this.stop(); throw err; });
    return this.loading;
  }
  // Nueva secuencia: los modelos empiezan desde cero y el tiempo cuenta desde la siguiente muestra.
  reset() {
    this.dual = new DualStream(); this.base = segmenter.total + segmenter.pending.length; this.fed = 0;
    this.synced = { en: false, es: false }; this.ends = new Map(); this.lag = { en: 0, es: 0 };
    for (const w of Object.values(this.workers)) w.postMessage({ type: 'reset' });
  }
  feed(samples) {
    if (!this.ready || !this.dual) return;
    this.fed += samples.length;
    for (const w of Object.values(this.workers)) w.postMessage({ type: 'audio', samples });
  }
  // Frase cerrada por el detector de voz.
  endPhrase(seg) {
    if (!this.dual) return;
    const end = Math.max(0, (seg.end - this.base) / 16000);
    this.ends.set(seg.id, { at: performance.now(), seconds: seg.length / 16000 });
    this.dual.endPhrase(seg.id, end);
    this.deliver();
  }
  onTokens(m) {
    if (!this.dual) return;
    // Se ignoran las piezas de la secuencia anterior hasta que el modelo confirma el reinicio.
    if (m.reset) { this.synced[m.lang] = true; return; }
    if (!this.synced[m.lang]) return;
    this.dual.add(m.lang, m.toks, m.until);
    // Retraso del modelo respecto al audio recibido (crece si la CPU no da abasto).
    this.lag[m.lang] = Math.max(0, this.fed / 16000 - m.until);
    if (m.ms) this.rtf = this.rtf == null ? m.ms / 1280 : 0.8 * this.rtf + 0.2 * (m.ms / 1280);
    this.deliver();
    if (settings.live && segmenter.seg) {
      const live = this.dual.live();
      const text = clean(live.text);
      if (settings.lang !== 'auto' && live.lang !== settings.lang) return;
      liveSeg = segmenter.seg.id;
      transcript.setLive(text, live.lang);
    }
  }
  deliver() {
    for (const p of this.dual.ready()) {
      const info = this.ends.get(p.id) || { at: performance.now(), seconds: 0 };
      this.ends.delete(p.id);
      const text = settings.lang !== 'auto' && p.lang !== settings.lang ? '' : p.text;
      onResult({ type: 'result', kind: 'final', segment: p.id, text, lang: p.lang, ms: performance.now() - info.at, seconds: info.seconds, stream: true }, 'kroko');
    }
  }
  // Al detener: un poco de silencio para que los modelos terminen la última frase.
  flush() { if (this.ready && this.dual) for (let i = 0; i < 16; i++) this.feed(new Float32Array(1600)); }
}

const engines = { moonshine: new Engine('moonshine'), whisper: new Engine('whisper'), parakeet: new Engine('parakeet'), kroko: new StreamEngine() };
const asr = {
  // Qué motor escribe el texto provisional y cuál la frase final, según el modo elegido.
  // «Rápido y preciso» en el ordenador: Parakeet escribe el texto provisional y Whisper large-v3-turbo (GPU) la frase final.
  live() { return engines[settings.engine === 'kroko' ? 'kroko' : settings.engine === 'parakeet' || (settings.engine === 'hybrid' && !MOBILE) ? 'parakeet' : settings.engine === 'whisper' ? 'whisper' : 'moonshine']; },
  final() { return engines[settings.engine === 'kroko' ? 'kroko' : settings.engine === 'parakeet' ? 'parakeet' : settings.engine === 'moonshine' ? 'moonshine' : 'whisper']; },
  markStale() { if (this.live().stale() || this.final().stale()) setStatus('El nuevo modelo se cargará al iniciar.'); },
  async load() {
    // Los modelos de la tarjeta gráfica terminaron de descargarse en segundo plano: se vuelve a usar la GPU.
    if (gpuRetry.state === 'ready' && settings.engine === 'kroko') { settings.engine = 'hybrid'; gpuRetry.state = 'idle'; }
    try { await this.loadNeeded(); } catch (e) {
      if (settings.engine === 'hybrid' && !TEST_MODE) {
        // Sin Whisper en la tarjeta gráfica, el motor de la CPU (Kroko).
        console.warn('Perfil con tarjeta gráfica no disponible:', e);
        settings.engine = 'kroko';
        if (e.download) {
          // La tarjeta gráfica ni siquiera llegó a usarse: falló la descarga de un archivo del modelo.
          const d = e.download;
          showNote(`No se pudo completar la descarga del modelo de alta precisión para la tarjeta gráfica: ${d.reason}`
            + `${fileNote(d)}. El problema está en la descarga, no en la tarjeta gráfica.`
            + ' Mientras tanto se utiliza el reconocimiento en la CPU. La descarga continúa en segundo plano;'
            + ' cuando termine, la tarjeta gráfica se utilizará al pulsar Empezar de nuevo.');
          retryGpuDownload();
        } else {
          showNote('No se pudo iniciar el modelo de alta precisión con la tarjeta gráfica; se utiliza el reconocimiento en la CPU. Detalle: ' + (e.message || e));
        }
        return this.load();
      }
      if (settings.engine !== 'parakeet' && settings.engine !== 'kroko') throw e;
      // Si el modelo no puede cargarse (memoria insuficiente, navegador sin soporte, descarga fallida), se usa
      // Moonshine, más ligero, en esta sesión. La próxima vez se vuelve a intentar.
      console.warn(settings.engine, 'no disponible:', e);
      settings.engine = 'moonshine';
      showNote(e.download
        ? `No se pudo completar la descarga del modelo de reconocimiento: ${e.download.reason}${fileNote(e.download)}. Se utiliza el modelo ligero en esta sesión.`
        : 'No se pudo cargar el modelo de máxima precisión en este equipo; se utiliza el modelo ligero. Detalle: ' + (e.message || e));
      await this.loadNeeded();
    }
  },
  async loadNeeded() {
    const need = new Set([this.live(), this.final()]);
    for (const e of Object.values(engines)) if (!need.has(e) && (e.worker || (e.workers && Object.keys(e.workers).length))) { e.stop(); delete engineInfo[e.kind]; }
    await Promise.all([...need].map((e) => e.load()));
    // Whisper large-v3-turbo sin GPU sería mucho más lento que el habla: se usa el motor de la CPU (Kroko).
    if (settings.engine === 'hybrid' && !TEST_MODE && engines.whisper.device !== 'webgpu') {
      engines.whisper.stop(); delete engineInfo.whisper;
      settings.engine = 'kroko';
      return this.loadNeeded();
    }
    $('progress').hidden = true;
    $('engine-info').textContent = settings.engine === 'hybrid'
      ? `En vivo: ${engineInfo[this.live().kind]} · Frase final: ${engineInfo.whisper}`
      : `Modelo ${engineInfo[this.live().kind]}`;
  },
  submitFinal(seg, audio) {
    if (settings.engine === 'kroko') { engines.kroko.endPhrase(seg); return; }
    // «Rápido y preciso» en el ordenador: Parakeet (CPU) y Whisper (GPU) transcriben la frase a la vez y se
    // comparan (ver chooseFinal). Whisper recibe como pista el idioma que Parakeet ya mostró en vivo.
    if (settings.engine === 'hybrid' && !MOBILE && engines.parakeet.ready) {
      if (!whisperTrusted || !engines.whisper.ready) { engines.parakeet.submitFinal(seg, audio); return; }
      pairs.set(seg.id, {});
      const live = liveLangs.get(seg.id);
      engines.whisper.submitFinal(seg, audio.slice(), live);
      engines.parakeet.submitFinal(seg, audio);
      return;
    }
    this.final().submitFinal(seg, audio);
  },
  submitLive(seg, audio) { return settings.engine === 'kroko' ? false : this.live().submitLive(seg, audio); },
};

// Descarga en segundo plano de los modelos del perfil con tarjeta gráfica, después de un corte de la conexión.
// Mientras tanto se transcribe con la CPU (Kroko). Cada archivo terminado queda en la caché, así que cada intento
// continúa donde quedó el anterior. Al terminar, la siguiente vez que se pulse Empezar se usa la tarjeta gráfica.
const GPU_RETRY_WAITS = [20e3, 60e3, 180e3, 300e3, 600e3];
const gpuRetry = { state: 'idle' }; // idle · downloading · ready · failed
function downloadOnly(file, msg) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL(file, import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'downloaded') { w.terminate(); resolve(); }
      else if (m.type === 'error') { w.terminate(); reject(loadError(m)); }
    };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'No se pudo iniciar la descarga.')); };
    w.postMessage({ type: 'download', ...msg });
  });
}
function retryGpuDownload() {
  if (gpuRetry.state !== 'idle') return;
  gpuRetry.state = 'downloading';
  (async () => {
    for (const wait of GPU_RETRY_WAITS) {
      await new Promise((r) => setTimeout(r, wait));
      try {
        // Se espera a que terminen las dos descargas, aunque una falle, para no repetir la otra a la vez.
        const done = await Promise.allSettled([
          downloadOnly('./parakeet-worker.js', {}),
          downloadOnly('./asr-worker.js', { modelKey: 'turbo', devicePref: settings.device }),
        ]);
        const failed = done.find((r) => r.status === 'rejected');
        if (failed) throw failed.reason;
        gpuRetry.state = 'ready';
        showNote(running
          ? 'Ya se descargó el modelo de alta precisión para la tarjeta gráfica. Se utilizará la próxima vez que pulse Empezar.'
          : 'Ya se descargó el modelo de alta precisión para la tarjeta gráfica. Se utilizará al pulsar Empezar.');
        return;
      } catch (e) { console.warn('Descarga en segundo plano sin completar:', e); }
    }
    gpuRetry.state = 'failed';
    showNote('No fue posible descargar el modelo para la tarjeta gráfica. En esta sesión se sigue utilizando la CPU; se volverá a intentar la próxima vez que abra la aplicación.');
  })();
}

const HALLUCINATIONS = [
  'gracias por ver el video', 'gracias por ver', 'subtitulos realizados por la comunidad de amaraorg',
  'subtitulado por la comunidad de amaraorg', 'suscribete', 'thanks for watching', 'thank you for watching',
  'please subscribe', 'you', 'musica', 'music', 'aplausos', 'applause',
];
const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

function clean(text) {
  // Quita anotaciones tipo [Música] o (risas) y frases que Whisper inventa en silencio.
  let t = text.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪+/g, ' ').replace(/\s+/g, ' ').trim();
  // Sin ninguna letra (solo ".", ",", "...") no es una frase.
  if (!/[A-Za-zÀ-ÿ]/.test(t)) return '';
  if (HALLUCINATIONS.includes(norm(t))) return '';
  // Si casi todo son las mismas palabras repetidas, es un bucle del modelo, no voz real.
  const words = t.toLowerCase().split(/[\s\-–—.,]+/).filter(Boolean);
  if (words.length >= 5 && new Set(words).size / words.length < 0.3) return '';
  // Tartamudeo inventado ("E-e-e-e-e-e", "aaaaah"): casi todo son una o dos letras repetidas.
  const letters = t.toLowerCase().replace(/[^a-zà-ÿ]/g, '');
  if (letters.length >= 5 && new Set(letters).size <= 2) return '';
  return collapseRepeats(t);
}

// Recorta repeticiones seguidas de una palabra o frase corta: "no no no no no no" -> "no no".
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

let liveSeg = 0;
// Menos de ~0,45 s de voz suele ser un golpe, una respiración o ruido, y es donde los modelos inventan frases.
const MIN_VOICED = 15;
// Frases finales en espera de la otra versión (Parakeet y Whisper), e idioma mostrado en vivo por frase.
const pairs = new Map();
const liveLangs = new Map();
// Coincidencia de las últimas frases comparables (las dos con 3 palabras o más): true si Whisper y Parakeet coinciden.
const agreement = [];
let whisperTrusted = true;

// Palabras de una frase sin acentos ni signos, para comparar dos versiones.
function wordsOf(t) { return norm(t || '').split(' ').filter((w) => w.length > 1); }
// Parecido entre dos versiones de una frase (coeficiente de Dice sobre las palabras): 1 = mismas palabras.
// Medido con llamadas reales: dos transcripciones correctas de la misma frase dan una mediana de 0,85; una
// traducción al inglés de una frase en español da 0 en la mayoría de los casos.
function similarity(a, b) {
  const A = new Set(wordsOf(a)), B = new Set(wordsOf(b));
  if (!A.size || !B.size) return null;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return (2 * common) / (A.size + B.size);
}
const AGREE = 0.25;
const textOf = (r) => (r.parts && r.parts.length > 1 ? r.parts.map((p) => p.text).join(' ') : r.text) || '';

// Elige la versión final de una frase. Whisper large-v3-turbo suele ser más preciso, pero en algunos equipos
// (controlador de la tarjeta gráfica, cálculo en fp16) elige mal el idioma o escribe texto sin sentido. Por eso
// solo se acepta si coincide razonablemente con Parakeet; si no, se conserva la versión de Parakeet.
function chooseFinal(pk, wh) {
  const p = clean(textOf(pk)), w = clean(textOf(wh));
  if (!w) return pk;
  // Sin texto de Parakeet suele ser un ruido (un timbre, una respiración), donde Whisper inventa frases cortas
  // («Phone ringing.»); solo se acepta si tiene al menos 3 palabras.
  if (!p) return whisperTrusted && wordsOf(w).length >= 3 ? wh : pk;
  const sim = similarity(p, w);
  // Parakeet con 1 o 2 palabras que Whisper también escribe («Okay.» frente a «Okay. Thank you.»): vale Whisper.
  const pw = wordsOf(p), ww = new Set(wordsOf(w));
  const contained = pw.length <= 2 && pw.every((x) => ww.has(x));
  if (wordsOf(p).length >= 3 && wordsOf(w).length >= 3) {
    agreement.push(sim >= AGREE);
    if (agreement.length > 10) agreement.shift();
    const bad = agreement.filter((x) => !x).length;
    if (whisperTrusted && agreement.length >= 6 && bad / agreement.length >= 0.6) {
      // Casi nunca coinciden: Whisper no funciona bien en este equipo. Se usa solo Parakeet en esta sesión.
      whisperTrusted = false;
      $('engine-info').textContent = `Modelo ${engineInfo.parakeet}`;
      console.warn('Whisper descartado: no coincide con Parakeet en', bad, 'de', agreement.length, 'frases');
      showNote('La corrección con la tarjeta gráfica no coincide con lo que se oye en este equipo; durante esta sesión se utiliza solo Parakeet.');
    }
  }
  if (sim < AGREE) console.info('Frase final de Parakeet (Whisper no coincide):', { parakeet: p, whisper: w, similitud: sim });
  return whisperTrusted && (sim >= AGREE || contained) ? wh : pk;
}

function onResult(m, kind) {
  if (m.kind === 'final' && pairs.has(m.segment)) {
    const pair = pairs.get(m.segment);
    pair[kind] = m;
    if (!pair.parakeet || !pair.whisper) return;
    pairs.delete(m.segment);
    liveLangs.delete(m.segment);
    const chosen = chooseFinal(pair.parakeet, pair.whisper);
    m = { ...chosen, ms: Math.max(pair.parakeet.ms || 0, pair.whisper.ms || 0) };
  }
  const text = clean(m.text);
  if (m.kind === 'final') {
    // Una frase que cambió de idioma llega en partes: cada idioma va en su propia línea.
    const parts = (m.parts && m.parts.length > 1 ? m.parts : [{ text: m.text, lang: m.lang }])
      .map((p) => ({ text: clean(p.text), lang: p.lang })).filter((p) => p.text);
    const first = parts[0] || { text: '', lang: m.lang };
    const pending = transcript.findPending(m.segment);
    // Momento en que empezó la frase, para poder escuchar el audio grabado desde ese punto.
    const begin = (pending ? pending.t : Date.now() - (m.ms || 0)) - (m.seconds || 0) * 1000;
    const made = [];
    let line = null;
    if (pending) { transcript.resolve(pending, first.text, first.lang); if (first.text) line = pending; }
    else {
      // Solo se borra la línea en vivo si era de esta misma frase (puede haber empezado otra).
      const sameSeg = !segmenter.seg || liveSeg === m.segment;
      if (first.text) line = transcript.add(first.text, first.lang, sameSeg);
      else if (sameSeg) transcript.setLive('', '');
    }
    if (line) made.push(line);
    for (const p of parts.slice(1)) if (line) { line = transcript.insertAfter(line, p.text, p.lang); made.push(line); }
    const r = recording || (lastRecording && lastRecording.accepting() ? lastRecording : null);
    for (const l of made) { l.start = begin; if (r) r.track(l); }
    if (r && r !== recording && made.length) r.save();
    const rtf = m.seconds ? m.ms / 1000 / m.seconds : 0;
    if (m.stream) {
      const lag = Math.max(engines.kroko.lag.en, engines.kroko.lag.es);
      $('speed').textContent = `Frase final ${(m.ms / 1000).toFixed(1)} s después de terminar${lag > 4 ? ' (el equipo va más lento que el habla: el texto llegará con retraso)' : ''}`;
    } else $('speed').textContent = `Última frase: ${m.seconds.toFixed(1)} s de audio procesados en ${(m.ms / 1000).toFixed(1)} s${rtf > 1 ? ' (más lento que el habla: el texto llegará con algo de retraso)' : ''}`;
  } else if (m.kind === 'live' && segmenter.seg && segmenter.seg.id === m.segment) {
    liveSeg = m.segment;
    if (settings.engine === 'hybrid' && wordsOf(text).length >= 3) liveLangs.set(m.segment, m.lang);
    transcript.setLive(text, m.lang);
  }
}

// ---------- Captura ----------
const capture = new AudioCapture(onSamples);
const segmenter = new Segmenter(SEGMENTATION);
let running = false;
let lastLiveLen = 0;

function onSamples(samples) {
  renderMeters(capture.levels(), running);
  // Kroko escucha sin cortes: recibe todo el audio, no solo las frases.
  const streaming = settings.engine === 'kroko';
  if (streaming && running) engines.kroko.feed(samples);
  for (const ev of segmenter.push(samples)) {
    if (ev.type === 'start') lastLiveLen = 0;
    // Menos de ~0,3 s de voz suele ser un golpe o un ruido: no se transcribe.
    if (ev.type === 'end' && ev.seg.voiced >= MIN_VOICED) {
      // El texto provisional se queda en su sitio (más tenue) hasta que llega la versión final.
      if (transcript.live && liveSeg === ev.seg.id) transcript.addPending(ev.seg.id, transcript.live.text, transcript.live.lang);
      asr.submitFinal(ev.seg, Segmenter.audioOf(ev.seg));
    }
    else if (ev.type === 'end' && liveSeg === ev.seg.id) transcript.setLive('', '');
    if (ev.type === 'grow' && settings.live && !streaming) {
      // Recalcula la línea en vivo en cuanto el motor queda libre: Moonshine cada ~0,25 s de audio nuevo,
      // Whisper cada ~0,6 s porque siempre procesa 30 s de audio aunque la frase sea corta.
      // Parakeet vuelve a procesar toda la frase en cada paso: el texto provisional se calcula cada ~1 s y solo
      // en equipos con margen (en uno lento, como el Zenbook, se reserva la CPU para las frases finales).
      const live = asr.live();
      // En un ordenador rápido (Parakeet a menos de 0,15 s por segundo de audio), cada ~0,5 s.
      const step = live.kind === 'whisper' ? 9600 : live.kind === 'parakeet' ? (live.rtf != null && live.rtf < 0.15 ? 8000 : 16000) : 4000;
      // Sin medición todavía: si Parakeet solo hace el texto provisional (otra unidad hace el final), se prueba.
      const roomy = live.kind !== 'parakeet' || (live.rtf == null ? asr.final() !== live : live.rtf < 0.3);
      if (roomy && ev.seg.length - lastLiveLen >= step && ev.seg.voiced > 3) {
        if (asr.submitLive(ev.seg, Segmenter.audioOf(ev.seg, false))) lastLiveLen = ev.seg.length;
      }
    }
  }
}

let starting = false;
async function start() {
  $('start').disabled = true;
  starting = true;
  // La pantalla ya compartida en el clic pasa a esta captura.
  const display = settings.source !== 'mic' ? pendingDisplay : null;
  if (display) pendingDisplay = null; else dropPendingDisplay();
  try {
    setStatus('Cargando el modelo…', 'busy');
    await engineDefaultReady;
    await asr.load();
    setStatus('Solicitando acceso al audio…', 'busy');
    capture.onSourceEnded = (kind, label, alive) => {
      if (!running) return;
      const name = kind === 'mic' ? `el micrófono (${label || 'sin nombre'})` : 'el audio del sistema';
      console.warn('Fuente terminada:', kind, label);
      if (alive) { showNote(`Se interrumpió ${name}. La captura continúa con la otra fuente.`); setStatus(listeningText(), 'on'); }
      else { stop(); setStatus(`Se interrumpió ${name} y no queda ninguna fuente activa. Pulse Empezar para reanudar.`, 'error'); }
    };
    capture.stop(); // por si quedó abierta una captura anterior
    await capture.start(settings.source, micEffectiveId(), settings.source === 'mic' ? '' : resolveSysDevice(), { denoise: settings.denoise && !MOBILE, display });
    listDevices();
    if (settings.historyMode === 'manual') startRecording();
    if (settings.engine === 'kroko') engines.kroko.reset();
    running = true;
    document.body.dataset.running = 'true';
    syncToggle();
    setStatus(listeningText(), 'on');
    keepAwake(true);
  } catch (err) {
    capture.stop();
    if (display) display.getTracks().forEach((t) => t.stop());
    setStatus(friendlyError(err), 'error');
    if (err && err.name === 'ShareError' && !MOBILE) openGuide('share', err);
  } finally {
    starting = false;
    $('start').disabled = false;
  }
}

function stop() {
  const seg = segmenter.flush();
  if (seg && seg.voiced > 6) asr.submitFinal(seg, Segmenter.audioOf(seg));
  if (settings.engine === 'kroko') engines.kroko.flush();
  // La grabación se cierra antes de liberar el micrófono para no perder los últimos segundos de audio.
  const rec = recording;
  recording = null;
  // Se libera la captura (micrófono y sistema). Antes no se liberaba y, al pulsar Empezar de nuevo, el audio
  // llegaba duplicado (dos capturas a la vez) y el texto salía sin sentido.
  if (rec) rec.stop().then(() => { recUI.refresh(); if (!running) capture.stop(); });
  else capture.stop();
  running = false;
  document.body.dataset.running = 'false';
  syncToggle();
  renderMeters({}, false);
  keepAwake(false);
  setStatus(rec ? 'Grabación guardada. Puede escucharla en Historial → Grabaciones.' : 'Detenido. El historial se conserva.');
}

// ---------- Modo Manual: grabaciones ----------
function startRecording() {
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const r = capture.recordStream();
    recording = new Recording(r && r.stream, r || {});
    lastRecording = recording;
  } catch (e) {
    console.warn('No se pudo iniciar la grabación:', e);
    recording = null;
  }
}
// Las frases que llegan durante la grabación (o justo después de Detener) quedan asociadas a ella.
transcript.subscribe((ev) => {
  const r = recording || (lastRecording && lastRecording.accepting() ? lastRecording : null);
  if (!r || !ev.line) return;
  if (ev.type === 'remove') r.track(ev.line, true);
  else if (ev.type === 'add' || ev.type === 'insert' || ev.type === 'update') r.track(ev.line);
  if (r !== recording) r.save();
});
const readyText = () => (settings.historyMode === 'manual' ? 'Listo. Pulse Grabar.' : 'Listo. Pulse Empezar.');
function showStartLabels() {
  const off = $('start').querySelector('.when-off');
  if (off) off.textContent = settings.historyMode === 'manual' ? 'Grabar' : 'Empezar';
}

// Sin Mezcla estéreo ni cable virtual, el audio del sistema se obtiene compartiendo la pantalla.
const needsShare = () => !MOBILE && settings.source !== 'mic' && resolveSysDevice() === DISPLAY;

function syncToggle() {
  if (!floating) return;
  const waiting = !running && needsShare();
  floating.doc.getElementById('float-toggle').textContent = running ? 'Detener' : waiting ? 'Compartir audio del sistema' : settings.historyMode === 'manual' ? 'Grabar' : 'Empezar';
  // Mientras espera ese clic, o con la captura detenida, la barra queda siempre visible aunque la ventana sea discreta.
  const host = floating.root || floating.doc.body;
  host.classList.toggle('needs-share', waiting);
  host.classList.toggle('idle', !running);
}

function listeningText() {
  const mic = (capture.micLabel ? `micrófono (${capture.micLabel})` : 'micrófono') + (capture.denoised ? ' con reducción de ruido' : '');
  const sys = capture.sysLabel ? `audio del sistema (${capture.sysLabel})` : 'audio del sistema';
  return { mic: `Escuchando: ${mic}`, system: `Escuchando: ${sys}`, both: `Escuchando: ${mic} y ${sys}` }[settings.source];
}

function friendlyError(err) {
  const n = err && err.name;
  if (n === 'NotAllowedError') return 'No se concedió permiso para usar el micrófono. Pulse Empezar de nuevo y acepte el permiso.';
  if (n === 'ShareError') return shareErrorText(err.reason);
  if (n === 'NotFoundError') return 'No se encontró ningún micrófono.';
  if (n === 'NotReadableError') return 'El micrófono está en uso por otra aplicación o no está disponible.';
  return (err && err.message) || String(err);
}

// Dispositivos de audio. Los altavoces no se pueden abrir directamente desde el navegador, pero Windows los
// ofrece como una entrada más: Mezcla estéreo, o la salida de un cable virtual (VB-Cable, VoiceMeeter).
// Esa entrada se elige sola; compartir pantalla queda como último recurso.
let inputs = [];
let commsDev = null; // micrófono predeterminado para comunicaciones (Chrome y Edge en Windows)
let defaultDev = null;
const bareLabel = (l) => (l || '').replace(/^(communications|comunicaciones|default|predeterminado)\s*-\s*/i, '');

// Sin elección manual se usa el micrófono predeterminado para comunicaciones del sistema, si el navegador lo ofrece.
function micEffectiveId() {
  return settings.micDeviceId || (commsDev ? 'communications' : '');
}
// El dispositivo real detrás del micrófono que se usará (para no tomarlo nunca como audio del sistema).
function micPhysical() {
  if (settings.micDeviceId) return inputs.find((d) => d.deviceId === settings.micDeviceId) || null;
  const d = commsDev || defaultDev;
  if (!d) return null;
  const name = bareLabel(d.label);
  return inputs.find((x) => x.label === name) || null;
}
function micDefaultText() {
  const d = commsDev || defaultDev;
  const name = d ? bareLabel(d.label) : '';
  const base = commsDev ? 'Predeterminado para comunicaciones' : 'Predeterminado del sistema';
  return name ? `${base} (${name})` : base;
}
async function listDevices() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  commsDev = all.find((d) => d.deviceId === 'communications') || null;
  defaultDev = all.find((d) => d.deviceId === 'default') || null;
  inputs = all.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications');
  const named = inputs.some((d) => d.label);
  $('dev-permission').hidden = named || !inputs.length;

  const mic = $('mic-device');
  mic.replaceChildren(new Option(micDefaultText(), ''));
  inputs.forEach((d, i) => mic.append(new Option(d.label || `Entrada de audio ${i + 1}`, d.deviceId)));
  mic.value = inputs.some((d) => d.deviceId === settings.micDeviceId) ? settings.micDeviceId : '';

  const sys = $('sys-device');
  const loops = loopbacks();
  sys.replaceChildren(new Option('Automático (recomendado)', ''));
  if (loops.length) {
    const g = document.createElement('optgroup');
    g.label = 'Entradas que capturan el audio del sistema';
    loops.forEach((d) => g.append(new Option(d.label, d.deviceId)));
    sys.append(g);
  }
  const others = inputs.filter((d) => !loops.includes(d));
  // Solo se ofrecen entradas que traen el sonido de la computadora: elegir aquí un micrófono mezclaría
  // dos veces la misma voz (con retraso y ruido distintos) y arruina la precisión.
  void others;
  const share = new Option('Compartir la pantalla con sonido (sin instalar nada)', DISPLAY);
  if (!navigator.mediaDevices.getDisplayMedia) share.disabled = true;
  sys.append(share);
  const keep = settings.sysDeviceId;
  const valid = keep === DISPLAY || loops.some((d) => d.deviceId === keep);
  // Un ajuste guardado que apunta a un micrófono (de versiones anteriores) vuelve a Automático.
  if (keep && !valid && named) { settings.sysDeviceId = ''; saveSettings(); }
  sys.value = valid ? keep : '';
  showSysChoice();
}

// Entradas que traen el sonido de la computadora, de la mejor a la peor, sin la que se usa como micrófono
// (por ejemplo, un cable virtual que se use como micrófono).
function loopbacks() {
  const micDev = micPhysical();
  const micId = micDev ? micDev.deviceId : '';
  return inputs
    .filter((d) => loopbackRank(d.label) >= 0 && !(micId && d.deviceId === micId))
    .sort((a, b) => loopbackRank(a.label) - loopbackRank(b.label));
}

function resolveSysDevice() {
  const chosen = settings.sysDeviceId;
  if (chosen === DISPLAY || loopbacks().some((d) => d.deviceId === chosen)) return chosen;
  const best = loopbacks()[0];
  return best ? best.deviceId : DISPLAY;
}

function showSysChoice() {
  const wantsSys = settings.source !== 'mic';
  const id = resolveSysDevice();
  const dev = inputs.find((d) => d.deviceId === id);
  const named = inputs.some((d) => d.label);
  $('sys-found').textContent = !wantsSys ? ''
    : dev && isCable(dev.label) ? `Audio del sistema: ${dev.label}. Para que funcione, «CABLE Input» debe ser el dispositivo de reproducción predeterminado de Windows (vea los pasos a continuación).`
    : dev ? `Audio del sistema: ${dev.label || 'entrada seleccionada'}.`
    : id === DISPLAY && settings.sysDeviceId === DISPLAY ? 'Audio del sistema: compartir la pantalla con sonido.'
    : !named ? 'Pulse el botón inferior para buscar Mezcla estéreo o un cable virtual.'
    : 'No se encontró ningún cable virtual ni Mezcla estéreo: el sonido del equipo se obtendrá compartiendo la pantalla. Para evitarlo, siga los pasos a continuación.';
  // La guía se muestra siempre que se use el audio del sistema; se abre sola si todavía falta configurarlo.
  const help = $('sys-help');
  help.hidden = !(wantsSys && named);
  if (wantsSys && named && !dev) help.open = true;
  $('display-note').hidden = !(wantsSys && id === DISPLAY);
}

async function askDeviceNames() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
  } catch (e) { setStatus(friendlyError(e), 'error'); }
  await listDevices();
}

// ---------- Ventana flotante ----------
let floating = null;

// En teléfonos y tabletas los subtítulos ocupan toda la pantalla dentro de la misma página.
function openStage() {
  if (floating) return;
  const root = $('stage');
  root.innerHTML = $('float-template').innerHTML;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'float-btn float-close';
  close.textContent = 'Cerrar';
  close.setAttribute('aria-label', 'Cerrar los subtítulos');
  root.querySelector('.float-bar').append(close);
  root.hidden = false;
  const view = new CaptionsView(root.querySelector('#float-captions'), transcript, settings);
  views.add(view);
  floating = { win: null, doc: document, root, view, status: root.querySelector('#float-status') };
  floating.status.textContent = $('status').textContent;
  applyFloatLook();
  root.querySelector('#float-toggle').addEventListener('click', () => floatToggle(null));
  close.addEventListener('click', () => {
    if (running) stop();
    views.delete(view); view.destroy();
    root.hidden = true; root.replaceChildren();
    floating = null;
    document.body.dataset.floating = 'false';
  });
  renderMeters(capture.levels(), running);
  syncToggle();
  document.body.dataset.floating = 'true';
}

// Devuelve true si la ventana de subtítulos quedó abierta.
async function openFloating() {
  if (MOBILE) { openStage(); return true; }
  if (floating) { try { floating.win.focus(); } catch (e) { /* */ } return true; }
  let win;
  const w = settings.winWidth, h = settings.winHeight;
  if ('documentPictureInPicture' in window) {
    win = await window.documentPictureInPicture.requestWindow({ width: w, height: h });
  } else {
    win = window.open('', 'ip-subtitulos', `popup=yes,width=${w},height=${h}`);
    if (!win) { setStatus('El navegador bloqueó la ventana. Permita las ventanas emergentes para este sitio.', 'error'); return false; }
    win.document.open();
    win.document.write('<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Subtítulos</title></head><body></body></html>');
    win.document.close();
    showNote('Este navegador no admite ventanas siempre visibles. Se abrió una ventana convencional que puede moverse y cambiar de tamaño.');
  }
  const doc = win.document;
  doc.title = 'Subtítulos · Interpreter Pro';
  doc.documentElement.lang = 'es';
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('../css/captions.css', import.meta.url).href;
  doc.head.append(link);
  doc.body.className = 'float-body';
  doc.body.innerHTML = $('float-template').innerHTML;
  const view = new CaptionsView(doc.getElementById('float-captions'), transcript, settings);
  views.add(view);
  floating = { win, doc, view, status: doc.getElementById('float-status') };
  floating.status.textContent = $('status').textContent;
  applyFloatLook();
  doc.getElementById('float-toggle').addEventListener('click', () => floatToggle(win));
  renderMeters(capture.levels(), running);
  syncToggle();
  const onClose = () => { views.delete(view); view.destroy(); floating = null; document.body.dataset.floating = 'false'; };
  win.addEventListener('pagehide', onClose);
  win.addEventListener('unload', onClose);
  document.body.dataset.floating = 'true';
  return true;
}

// El fondo de la ventana sigue al color elegido, y en la ventana discreta la barra solo aparece al pasar el ratón
// (siempre encima del texto, nunca sobre él).
function applyFloatLook() {
  if (!floating) return;
  if (floating.root) { floating.root.style.background = settings.bgColor; return; }
  floating.doc.body.style.background = settings.bgColor;
  floating.doc.body.classList.toggle('compact', !!settings.floatCompact);
}

// Mantiene la pantalla encendida mientras se transcribe (importante en teléfonos).
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* no disponible */ }
}
document.addEventListener('visibilitychange', () => { if (running && document.visibilityState === 'visible') keepAwake(true); });

// ---------- Utilidades ----------
const mb = (b) => (b / 1048576).toFixed(0) + ' MB';
const labelOf = (k) => ({ parakeet: 'Parakeet v3', 'moonshine-tiny': 'Moonshine tiny', 'moonshine-base': 'Moonshine base', tiny: 'Whisper tiny', base: 'Whisper base', small: 'Whisper small', turbo: 'Whisper large-v3-turbo' }[k] || k);

function showNote(msg) {
  const n = $('note');
  n.textContent = msg;
  n.hidden = false;
}

function download(name, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'text/plain;charset=utf-8' }));
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---------- Eventos ----------
bindSettings();
listDevices();
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', listDevices);
// Un solo botón: abre la ventana flotante y empieza a escuchar; si ya escucha, se detiene.
$('start').addEventListener('click', async () => {
  if (running) { stop(); return; }
  // El audio debe activarse dentro del mismo clic: Safari en iPhone y iPad no lo permite después.
  capture.prime(settings.denoise && !MOBILE);
  // Primer uso en el ordenador: se pregunta qué se quiere subtitular.
  if (!MOBILE && !settings.onboarded) { openGuide('source'); return; }
  const share = needsShare();
  if (share) {
    // Hasta compartir bien una vez, primero se explica qué elegir; después el selector se abre directamente.
    if (!settings.shareOk || shareKind() === 'none') { openGuide('share'); return; }
    try { await shareSystemAudio(); } catch (e) { openGuide('share', e); return; }
  }
  launch(share);
});

// ---------- Ayuda inicial: qué subtitular y cómo compartir el sonido del equipo ----------
// La pantalla se comparte en el mismo clic, antes de cargar los modelos: Chrome 111 o posterior solo abre el
// selector durante unos segundos tras el clic, y la primera descarga de los modelos tarda mucho más.
let pendingDisplay = null;
function dropPendingDisplay() {
  if (pendingDisplay) pendingDisplay.getTracks().forEach((t) => t.stop());
  pendingDisplay = null;
}
async function shareSystemAudio(win = null) {
  dropPendingDisplay();
  pendingDisplay = await requestDisplayAudio(win);
  // Si se deja de compartir antes de empezar, se descarta.
  const s = pendingDisplay;
  s.getAudioTracks().forEach((t) => t.addEventListener('ended', () => { if (pendingDisplay === s) dropPendingDisplay(); }));
  if (!settings.shareOk) { settings.shareOk = true; saveSettings(); }
}

// Abre la ventana de subtítulos y empieza a escuchar. Tras compartir la pantalla, Chrome 139 o posterior permite
// abrir la ventana sin otro clic; en versiones anteriores se ofrece el botón «Abrir subtítulos».
async function launch(afterShare = false) {
  if ($('settings-dlg').open) $('settings-dlg').close();
  let opened = false;
  try { opened = await openFloating(); } catch (e) { console.warn('Sin ventana flotante:', e); }
  if (!running && !starting) start();
  if (!opened && afterShare) openGuide('ready');
}

// Botón de la ventana de subtítulos: el selector se abre con el clic hecho en esa ventana.
async function floatToggle(win) {
  if (running) { stop(); return; }
  if (starting) return;
  capture.prime(settings.denoise && !MOBILE);
  if (needsShare() && !pendingDisplay) {
    if (shareKind() === 'none') { openGuide('share'); try { window.focus(); } catch (e) { /* */ } return; }
    try { await shareSystemAudio(win); } catch (e) {
      setStatus(friendlyError(e), 'error');
      openGuide('share', e);
      try { window.focus(); } catch (x) { /* */ }
      return;
    }
  }
  start();
}

const guide = $('guide-dlg');
let guideKeep = false; // al cerrar la guía tras compartir, la pantalla compartida se conserva para la captura
function openGuide(step, err = null) {
  for (const sec of guide.querySelectorAll('[data-guide]')) sec.hidden = sec.dataset.guide !== step;
  if (step === 'source') {
    for (const b of guide.querySelectorAll('[data-source]')) b.setAttribute('aria-pressed', String(settings.onboarded && b.dataset.source === settings.source));
  }
  if (step === 'share') {
    const kind = shareKind();
    renderShareGuide($('guide-share-body'), kind);
    $('guide-share').hidden = kind === 'none';
    $('guide-share').textContent = running ? 'Detener y compartir el sonido' : 'Compartir el sonido';
    $('guide-cable').hidden = kind !== 'system';
    showGuideError(err);
  }
  if (!guide.open) { if (guide.showModal) guide.showModal(); else guide.setAttribute('open', ''); }
  const focus = guide.querySelector(step === 'share' ? '#guide-share:not([hidden])' : step === 'ready' ? '#guide-open' : '[data-source]');
  if (focus) focus.focus();
}
function closeGuide(keep = false) {
  guideKeep = keep;
  if (guide.close) guide.close(); else { guide.removeAttribute('open'); guide.dispatchEvent(new Event('close')); }
}
guide.addEventListener('close', () => {
  if (!guideKeep && !running && !starting) dropPendingDisplay();
  guideKeep = false;
});
function showGuideError(err) {
  const box = $('guide-error');
  const reason = err && err.name === 'ShareError' ? err.reason : err ? 'other' : '';
  box.hidden = !reason;
  box.textContent = reason ? shareErrorText(reason) : '';
  const mock = $('guide-share-body').querySelector('.pk');
  const n = shareErrorStep(reason);
  if (mock) { if (n) mock.dataset.focus = String(n); else delete mock.dataset.focus; }
  for (const li of $('guide-share-body').querySelectorAll('[data-step-n]')) li.classList.toggle('focus', Number(li.dataset.stepN) === n);
  if (reason) box.scrollIntoView({ block: 'nearest' });
}
guide.querySelector('[data-guide="source"]').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-source]');
  if (!b) return;
  capture.prime(settings.denoise && !MOBILE);
  setSetting('source', b.dataset.source);
  settings.onboarded = true;
  saveSettings();
  if (running) { closeGuide(); return; }
  if (needsShare()) { openGuide('share'); return; }
  closeGuide();
  launch();
});
$('guide-share').addEventListener('click', async () => {
  const btn = $('guide-share');
  if (running) stop();
  capture.prime(settings.denoise && !MOBILE);
  showGuideError(null);
  btn.disabled = true;
  try { await shareSystemAudio(); } catch (e) { showGuideError(e); return; } finally { btn.disabled = false; }
  closeGuide(true);
  launch(true);
});
$('guide-mic').addEventListener('click', () => {
  capture.prime(settings.denoise && !MOBILE);
  setSetting('source', 'mic');
  settings.onboarded = true;
  saveSettings();
  closeGuide();
  if (running) stop();
  launch();
});
$('guide-open').addEventListener('click', async () => {
  closeGuide(true);
  try { await openFloating(); } catch (e) { console.warn('Sin ventana flotante:', e); }
  if (!running && !starting) start();
});
$('guide-cable-btn').addEventListener('click', () => {
  closeGuide();
  openDialog('settings-dlg');
  listDevices().then(() => { const h = $('sys-help'); if (!h.hidden) { h.open = true; h.scrollIntoView({ block: 'center' }); } });
});
$('open-share-guide').addEventListener('click', () => openGuide('share'));

// Menús de Historial y Ajustes.
function openDialog(id) {
  const d = $(id);
  if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  if (id === 'history-dlg') pageView.toBottom && pageView.toBottom();
}
$('open-settings').addEventListener('click', () => { openDialog('settings-dlg'); listDevices(); });
$('dev-permission').addEventListener('click', askDeviceNames);
$('sys-rescan').addEventListener('click', askDeviceNames);
$('open-history').addEventListener('click', () => openDialog('history-dlg'));
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => {
    const r = d.getBoundingClientRect();
    const outside = e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    if (outside || e.target.closest('[data-close]')) { if (d.close) d.close(); else d.removeAttribute('open'); }
  });
}
$('dl-txt').addEventListener('click', () => download('subtitulos.txt', transcript.asText()));
$('clear').addEventListener('click', () => {
  const b = $('clear');
  if (b.dataset.confirm === 'true') { transcript.clear(); b.dataset.confirm = 'false'; b.textContent = 'Borrar historial'; return; }
  b.dataset.confirm = 'true';
  b.textContent = 'Pulse de nuevo para confirmar';
  setTimeout(() => { b.dataset.confirm = 'false'; b.textContent = 'Borrar historial'; }, 4000);
});
const recUI = initRecordingsUI({ $, download, openDialog, isRecording: () => !!recording, settings });
$('open-history').addEventListener('click', () => recUI.refresh());
purgeOlderThan(Number(settings.recDays)).catch(() => {});
const showCount = () => { $('count').textContent = transcript.lines.length ? `· ${transcript.lines.length}` : ''; };
transcript.subscribe(showCount);
showCount();
applyFloatLook();

if (!('documentPictureInPicture' in window) && !MOBILE) $('float-hint').hidden = false;
// El motor predeterminado ya se aplicó al cargar los ajustes (Kroko en el ordenador, Moonshine en el teléfono).
// Perfil por equipo: en un ordenador con tarjeta gráfica real (WebGPU) y más de 4 GB, la frase final se
// transcribe con Whisper large-v3-turbo (el modelo de Vibe), y Parakeet escribe el texto provisional.
// En los demás equipos (como el Zenbook o un i7-3517U), Kroko en streaming en la CPU.
const engineDefaultReady = (TEST_MODE || MOBILE) ? Promise.resolve() : capableGpu().then((ok) => {
  if (ok && settings.engine === 'kroko') { settings.engine = 'hybrid'; settings.model = 'turbo'; settings.device = 'auto'; showEngine(); }
});

// Con GPU disponible, el modelo turbo es el más preciso y va rápido.
if (settings.engine === 'whisper' && settings.model !== 'turbo') {
  capableGpu().then((ok) => { if (ok && settings.model !== 'turbo') $('turbo-hint').hidden = false; });
}
if (!MOBILE && (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia)) $('system-hint').hidden = false;
setStatus(readyText());
if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
  setStatus(window.isSecureContext ? 'Este navegador no permite capturar audio.' : 'La captura de audio requiere abrir la página con https://.', 'error');
}

// Para pruebas automáticas.
window.__ip = { get floating() { return floating; }, transcript, settings, asr, segmenter, capture, onSamples, onResult, openFloating, MOBILE };
