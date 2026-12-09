import { AudioCapture, Segmenter, DISPLAY, loopbackRank } from './audio.js';
import { Transcript } from './transcript.js';
import { CaptionsView } from './captions-view.js';

const $ = (id) => document.getElementById(id);

// ---------- Ajustes ----------
const DEFAULTS = {
  source: 'mic', micDeviceId: '', sysDeviceId: '', lang: 'auto', engine: 'moonshine', settingsVersion: 0, mModel: 'base', model: 'base', device: 'auto', live: true,
  vadPreset: 'conversation', sensitivity: 5, silenceMs: 600, maxSeconds: 8, floatCompact: true,
  fontSize: 28, lineHeight: 1.35, fontFamily: 'system-ui, "Segoe UI", Roboto, Arial, sans-serif', bold: false,
  theme: 'dark', textColor: '#ffffff', bgColor: '#101418', bgOpacity: 88, showLangTags: true, showTimes: false,
  winWidth: 720, winHeight: 260,
};
const SKEY = 'ip.settings.v1';
// Modos de corte de frases: sensibilidad (1-10), pausa en ms y duración máxima en s.
const PRESETS = {
  conversation: { sensitivity: 5, silenceMs: 600, maxSeconds: 8,
    help: 'Para una persona hablando al micrófono. Escribe cada frase al hacer una pausa corta; el texto provisional aparece mientras habla.' },
  noisy: { sensitivity: 3, silenceMs: 500, maxSeconds: 6,
    help: 'Para el audio del sistema, VB-Cable o ruido de fondo: ignora mejor el fondo y corta las frases antes aunque no haya silencio.' },
  fast: { sensitivity: 6, silenceMs: 400, maxSeconds: 5,
    help: 'Frases cortas que aparecen casi al instante. Puede partir alguna frase en dos.' },
  custom: { help: 'Estás usando valores personalizados. Elige una opción para volver a los recomendados.' },
};
const VAD_KEYS = ['sensitivity', 'silenceMs', 'maxSeconds'];
// Combinaciones de colores probadas para leer bien a cualquier distancia.
const THEMES = {
  dark: { textColor: '#ffffff', bgColor: '#101418' },
  yellow: { textColor: '#ffd84d', bgColor: '#000000' },
  light: { textColor: '#111418', bgColor: '#f6f6f1' },
};
let settings = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(SKEY) || '{}');
  settings = { ...DEFAULTS, ...saved };
  // Versiones anteriores guardaban 700 ms / 12 s: se pasa al modo recomendado.
  // Moonshine es el motor principal desde diciembre de 2026: los ajustes antiguos (sin motor) pasan a Moonshine.
  if (!saved.engine) settings.engine = 'moonshine';
  // Versión 3: el modo "Rápido y preciso" (Moonshine + Whisper) se elige solo si hay tarjeta gráfica (ver chooseDefaultEngine).
  delete settings.needsEngineDefault;
  if ((saved.settingsVersion || 0) < 3) settings.needsEngineDefault = true;
  // Versión 4: la ventana discreta (sin barra fija) pasa a ser la predeterminada.
  if ((saved.settingsVersion || 0) < 4) settings.floatCompact = true;
  delete settings.winOpacity;
  if (!saved.vadPreset) Object.assign(settings, { vadPreset: 'conversation' }, pick(PRESETS.conversation, VAD_KEYS));
} catch (e) { /* sin almacenamiento */ }
function pick(o, keys) { const r = {}; for (const k of keys) r[k] = o[k]; return r; }
const saveSettings = () => {
  const { needsEngineDefault, ...keep } = settings;
  try { localStorage.setItem(SKEY, JSON.stringify(keep)); } catch (e) { /* */ }
};
if (settings.settingsVersion === 3) { settings.settingsVersion = 4; saveSettings(); }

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
      if (key === 'vadPreset' && PRESETS[val] && val !== 'custom') {
        Object.assign(settings, pick(PRESETS[val], VAD_KEYS));
        VAD_KEYS.forEach(showSetting);
      } else if (VAD_KEYS.includes(key) && settings.vadPreset !== 'custom') {
        settings.vadPreset = 'custom';
        showSetting('vadPreset');
      }
      saveSettings();
      onSettingChanged(key);
    });
  }
  for (const key of Object.keys(DEFAULTS)) showSetting(key);
  showPresetHelp();
  showEngine();
}

function showEngine() {
  for (const el of document.querySelectorAll('[data-when-engine]')) el.hidden = !el.dataset.whenEngine.split(' ').includes(settings.engine);
}

function showPresetHelp() {
  const p = PRESETS[settings.vadPreset] || PRESETS.custom;
  $('preset-help').textContent = p.help;
}

function onSettingChanged(key) {
  views.forEach((v) => v.applySettings(settings));
  if (key === 'vadPreset' || VAD_KEYS.includes(key)) { segmenter.set(settings); showPresetHelp(); }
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
    if (settings.engine === 'hybrid' && settings.model !== 'turbo' && navigator.gpu) {
      navigator.gpu.requestAdapter().then((a) => { if (a && settings.engine === 'hybrid') setSetting('model', 'turbo'); }).catch(() => {});
    }
  }
  if (key === 'model' && settings.model === 'turbo') $('turbo-hint').hidden = true;
  if ((key === 'winWidth' || key === 'winHeight') && floating && floating.win.resizeTo) {
    try { floating.win.resizeTo(settings.winWidth, settings.winHeight); } catch (e) { /* algunos navegadores no lo permiten */ }
  }
  if (['source', 'micDeviceId', 'sysDeviceId'].includes(key)) showSysChoice();
  if (key === 'source' && running) setStatus('La fuente nueva se usará al volver a empezar.');
}

// ---------- Estado y medidores ----------
function setStatus(msg, kind = '') {
  const s = $('status');
  s.textContent = msg;
  s.dataset.kind = kind;
  if (floating) floating.status.textContent = msg;
}

function renderMeters(levels, active) {
  const targets = [document];
  if (floating) targets.push(floating.doc);
  for (const d of targets) {
    for (const kind of ['mic', 'system']) {
      const box = d.querySelector(`[data-meter="${kind}"]`);
      if (!box) continue;
      const on = active && kind in levels;
      box.dataset.on = on ? 'true' : 'false';
      box.style.setProperty('--lvl', on ? levels[kind].toFixed(3) : '0');
      box.title = on ? (kind === 'mic' ? 'Escuchando el micrófono' : 'Escuchando el audio del sistema') : 'Sin escuchar';
    }
  }
}

// ---------- Motor de reconocimiento ----------
// Cada motor vive en su propio Web Worker. Con "Rápido y preciso" hay dos: Moonshine escribe el texto
// provisional al instante y Whisper vuelve a transcribir cada frase al cerrarla, con más precisión.
const downloads = {}; // progreso de descarga de todos los motores
const engineInfo = {};

class Engine {
  constructor(kind) { this.kind = kind; this.worker = null; this.ready = false; this.loading = null; this.loadedKey = ''; this.busy = false; this.queue = []; }
  key() {
    return this.kind === 'whisper'
      ? `whisper|${settings.model}|${settings.device}`
      // Moonshine carga los modelos según el idioma: cambiar de idioma puede requerir otro modelo.
      : `moonshine|${settings.mModel}|${settings.lang}`;
  }
  stale() { return this.loadedKey && this.loadedKey !== this.key(); }
  stop() { if (this.worker) this.worker.terminate(); this.worker = null; this.ready = false; this.loading = null; this.loadedKey = ''; }
  load() {
    const key = this.key();
    if (this.ready && this.loadedKey === key) return Promise.resolve();
    if (this.loading && this.loadingKey === key) return this.loading;
    if (this.worker) this.worker.terminate();
    this.ready = false; this.busy = false; this.queue = [];
    const file = this.kind === 'whisper' ? './asr-worker.js' : './moonshine-worker.js';
    this.worker = new Worker(new URL(file, import.meta.url), { type: 'module' });
    this.loadingKey = key;
    this.loading = new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'progress') {
          if (m.file) downloads[this.kind + m.file] = { loaded: m.loaded, total: m.total };
          const all = Object.values(downloads);
          const loaded = all.reduce((x, f) => x + f.loaded, 0);
          const total = all.reduce((x, f) => x + f.total, 0);
          setStatus(`Descargando los modelos: ${mb(loaded)} de ${mb(total)}. Solo la primera vez.`, 'busy');
          $('progress').hidden = false;
          $('progress').value = total ? loaded / total : 0;
        } else if (m.type === 'status') {
          setStatus(m.message, 'busy');
        } else if (m.type === 'warn') {
          showNote(m.message);
        } else if (m.type === 'ready') {
          this.ready = true; this.loadedKey = key; this.loading = null;
          engineInfo[this.kind] = `${labelOf(m.model)} en ${m.device === 'webgpu' ? 'GPU' : 'CPU'}`;
          resolve();
        } else if (m.type === 'result' || m.type === 'error') {
          this.busy = false;
          if (m.type === 'error') { console.error(m.message); showNote('Error al transcribir: ' + m.message); }
          else onResult(m, this.kind);
          this.pump();
        }
      };
      this.worker.onerror = (e) => { this.loading = null; reject(new Error(e.message || 'No se pudo iniciar el motor.')); };
    });
    this.worker.postMessage({
      type: 'load', lang: settings.lang, devicePref: settings.device,
      modelKey: this.kind === 'whisper' ? settings.model : settings.mModel,
    });
    return this.loading;
  }
  // Las frases cerradas tienen prioridad; la línea en vivo solo se calcula si no hay nada pendiente.
  submitFinal(seg, audio) {
    this.queue = this.queue.filter((j) => !(j.kind === 'live' && j.segment === seg.id));
    this.queue.push({ kind: 'final', segment: seg.id, audio });
    this.pump();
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
    this.worker.postMessage({ type: 'transcribe', kind: job.kind, segment: job.segment, audio: job.audio, lang: settings.lang }, [job.audio.buffer]);
  }
}

const engines = { moonshine: new Engine('moonshine'), whisper: new Engine('whisper') };
const asr = {
  // Qué motor escribe el texto provisional y cuál la frase final, según el modo elegido.
  live() { return engines[settings.engine === 'whisper' ? 'whisper' : 'moonshine']; },
  final() { return engines[settings.engine === 'moonshine' ? 'moonshine' : 'whisper']; },
  markStale() { if (this.live().stale() || this.final().stale()) setStatus('El modelo nuevo se cargará al empezar.'); },
  async load() {
    const need = new Set([this.live(), this.final()]);
    for (const e of Object.values(engines)) if (!need.has(e) && e.worker) { e.stop(); delete engineInfo[e.kind]; }
    await Promise.all([...need].map((e) => e.load()));
    $('progress').hidden = true;
    $('engine-info').textContent = settings.engine === 'hybrid'
      ? `En vivo: ${engineInfo.moonshine} · Frase final: ${engineInfo.whisper}`
      : `Modelo ${engineInfo[this.live().kind]}`;
  },
  submitFinal(seg, audio) { this.final().submitFinal(seg, audio); },
  submitLive(seg, audio) { return this.live().submitLive(seg, audio); },
};

const HALLUCINATIONS = [
  'gracias por ver el video', 'gracias por ver', 'subtitulos realizados por la comunidad de amaraorg',
  'subtitulado por la comunidad de amaraorg', 'suscribete', 'thanks for watching', 'thank you for watching',
  'please subscribe', 'you', 'musica', 'music', 'aplausos', 'applause',
];
const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

function clean(text) {
  // Quita anotaciones tipo [Música] o (risas) y frases que Whisper inventa en silencio.
  let t = text.replace(/\[[^\]]*\]|\([^)]*\)|♪+/g, ' ').replace(/\s+/g, ' ').trim();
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
function onResult(m, kind) {
  const text = clean(m.text);
  if (m.kind === 'final') {
    const pending = transcript.findPending(m.segment);
    if (pending) transcript.resolve(pending, text, m.lang);
    else {
      // Solo se borra la línea en vivo si era de esta misma frase (puede haber empezado otra).
      const sameSeg = !segmenter.seg || liveSeg === m.segment;
      if (text) transcript.add(text, m.lang, sameSeg);
      else if (sameSeg) transcript.setLive('', '');
    }
    const rtf = m.seconds ? m.ms / 1000 / m.seconds : 0;
    $('speed').textContent = `Última frase: ${m.seconds.toFixed(1)} s de audio en ${(m.ms / 1000).toFixed(1)} s${rtf > 1 ? ' (más lento que el habla; prueba un modelo más pequeño)' : ''}`;
  } else if (m.kind === 'live' && segmenter.seg && segmenter.seg.id === m.segment) {
    liveSeg = m.segment;
    transcript.setLive(text, m.lang);
  }
}

// ---------- Captura ----------
const capture = new AudioCapture(onSamples);
const segmenter = new Segmenter(settings);
let running = false;
let lastLiveLen = 0;

function onSamples(samples) {
  renderMeters(capture.levels(), running);
  for (const ev of segmenter.push(samples)) {
    if (ev.type === 'start') lastLiveLen = 0;
    // Menos de ~0,3 s de voz suele ser un golpe o un ruido: no se transcribe.
    if (ev.type === 'end' && ev.seg.voiced >= MIN_VOICED) {
      // El texto provisional se queda en su sitio (más tenue) hasta que llega la versión final.
      if (transcript.live && liveSeg === ev.seg.id) transcript.addPending(ev.seg.id, transcript.live.text, transcript.live.lang);
      asr.submitFinal(ev.seg, Segmenter.audioOf(ev.seg));
    }
    else if (ev.type === 'end' && liveSeg === ev.seg.id) transcript.setLive('', '');
    if (ev.type === 'grow' && settings.live) {
      // Recalcula la línea en vivo en cuanto el motor queda libre: Moonshine cada ~0,25 s de audio nuevo,
      // Whisper cada ~0,6 s porque siempre procesa 30 s de audio aunque la frase sea corta.
      const step = settings.engine === 'whisper' ? 9600 : 4000;
      if (ev.seg.length - lastLiveLen >= step && ev.seg.voiced > 3) {
        if (asr.submitLive(ev.seg, Segmenter.audioOf(ev.seg, false))) lastLiveLen = ev.seg.length;
      }
    }
  }
}

async function start() {
  $('start').disabled = true;
  try {
    setStatus('Cargando el modelo…', 'busy');
    await engineDefaultReady;
    await asr.load();
    setStatus('Pidiendo permiso para escuchar…', 'busy');
    capture.onSourceEnded = (kind, label, alive) => {
      if (!running) return;
      const name = kind === 'mic' ? `el micrófono (${label || 'sin nombre'})` : 'el audio del sistema';
      console.warn('Fuente terminada:', kind, label);
      if (alive) { showNote(`Se cortó ${name}. Sigo escuchando la otra fuente.`); setStatus(listeningText(), 'on'); }
      else { stop(); setStatus(`Se cortó ${name} y no queda ninguna fuente. Pulsa Empezar para volver a escuchar.`, 'error'); }
    };
    await capture.start(settings.source, settings.micDeviceId, settings.source === 'mic' ? '' : resolveSysDevice());
    listDevices();
    running = true;
    document.body.dataset.running = 'true';
    syncToggle();
    setStatus(listeningText(), 'on');
  } catch (err) {
    capture.stop();
    setStatus(friendlyError(err), 'error');
  } finally {
    $('start').disabled = false;
  }
}

function stop() {
  const seg = segmenter.flush();
  if (seg && seg.voiced > 6) asr.submitFinal(seg, Segmenter.audioOf(seg));
  capture.stop();
  running = false;
  document.body.dataset.running = 'false';
  syncToggle();
  renderMeters({}, false);
  setStatus('Detenido. El historial se conserva.');
}

function syncToggle() {
  if (floating) floating.doc.getElementById('float-toggle').textContent = running ? 'Detener' : 'Empezar';
}

function listeningText() {
  const mic = capture.micLabel ? `el micrófono (${capture.micLabel})` : 'el micrófono';
  const sys = capture.sysLabel ? `la computadora (${capture.sysLabel})` : 'el audio de la computadora';
  return { mic: `Escuchando ${mic}`, system: `Escuchando ${sys}`, both: `Escuchando ${mic} y ${sys}` }[settings.source];
}

function friendlyError(err) {
  const n = err && err.name;
  if (n === 'NotAllowedError') return 'No se dio permiso para escuchar. Vuelve a pulsar Empezar y acepta el permiso.';
  if (n === 'NotFoundError') return 'No se encontró ningún micrófono.';
  return (err && err.message) || String(err);
}

// Dispositivos de audio. Los altavoces no se pueden abrir directamente desde el navegador, pero Windows los
// ofrece como una entrada más: Mezcla estéreo, o la salida de un cable virtual (VB-Cable, VoiceMeeter).
// Esa entrada se elige sola; compartir pantalla queda como último recurso.
let inputs = [];
async function listDevices() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  inputs = (await navigator.mediaDevices.enumerateDevices())
    .filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
  const named = inputs.some((d) => d.label);
  $('dev-permission').hidden = named || !inputs.length;

  const mic = $('mic-device');
  mic.replaceChildren(new Option('El de siempre (predeterminado)', ''));
  inputs.forEach((d, i) => mic.append(new Option(d.label || `Entrada de audio ${i + 1}`, d.deviceId)));
  mic.value = inputs.some((d) => d.deviceId === settings.micDeviceId) ? settings.micDeviceId : '';

  const sys = $('sys-device');
  const loops = loopbacks();
  sys.replaceChildren(new Option('Automático (recomendado)', ''));
  if (loops.length) {
    const g = document.createElement('optgroup');
    g.label = 'Sonido de la computadora';
    loops.forEach((d) => g.append(new Option(d.label, d.deviceId)));
    sys.append(g);
  }
  const others = inputs.filter((d) => !loops.includes(d));
  // Solo se ofrecen entradas que traen el sonido de la computadora: elegir aquí un micrófono mezclaría
  // dos veces la misma voz (con retraso y ruido distintos) y arruina la precisión.
  void others;
  const share = new Option('Compartir pantalla o pestaña (último recurso)', DISPLAY);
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
// (por ejemplo, el VB-Cable de NoiseClear).
function loopbacks() {
  const micId = settings.micDeviceId;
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
    : dev ? `Se escuchará: ${dev.label || 'la entrada elegida'}.`
    : !named ? 'Pulsa el botón de abajo para buscar la Mezcla estéreo o un cable virtual.'
    : 'No encontré la Mezcla estéreo ni un cable virtual.';
  $('sys-help').hidden = !(wantsSys && named && !loopbacks().length);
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

async function openFloating() {
  if (floating) { try { floating.win.focus(); } catch (e) { /* */ } return; }
  let win;
  const w = settings.winWidth, h = settings.winHeight;
  if ('documentPictureInPicture' in window) {
    win = await window.documentPictureInPicture.requestWindow({ width: w, height: h });
  } else {
    win = window.open('', 'ip-subtitulos', `popup=yes,width=${w},height=${h}`);
    if (!win) { setStatus('El navegador bloqueó la ventana. Permite las ventanas emergentes para esta página.', 'error'); return; }
    win.document.open();
    win.document.write('<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Subtítulos</title></head><body></body></html>');
    win.document.close();
    showNote('Tu navegador no permite ventanas siempre visibles. Se abrió una ventana normal que puedes mover y cambiar de tamaño.');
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
  doc.getElementById('float-toggle').addEventListener('click', () => (running ? stop() : start()));
  renderMeters(capture.levels(), running);
  syncToggle();
  const onClose = () => { views.delete(view); view.destroy(); floating = null; document.body.dataset.floating = 'false'; };
  win.addEventListener('pagehide', onClose);
  win.addEventListener('unload', onClose);
  document.body.dataset.floating = 'true';
}

// El fondo de la ventana sigue al color elegido, y en la ventana discreta la barra solo aparece al pasar el ratón.
function applyFloatLook() {
  if (!floating) return;
  floating.doc.body.style.background = settings.bgColor;
  floating.doc.body.classList.toggle('compact', !!settings.floatCompact);
}

// ---------- Utilidades ----------
const mb = (b) => (b / 1048576).toFixed(0) + ' MB';
const labelOf = (k) => ({ 'moonshine-tiny': 'Moonshine tiny', 'moonshine-base': 'Moonshine base', tiny: 'Whisper tiny', base: 'Whisper base', small: 'Whisper small', turbo: 'Whisper large-v3-turbo' }[k] || k);

function showNote(msg) {
  const n = $('note');
  n.textContent = msg;
  n.hidden = false;
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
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
// Compartir pantalla necesita su propio clic, así que en ese caso se empieza desde la ventana.
$('start').addEventListener('click', async () => {
  if (running) { stop(); return; }
  try { await openFloating(); } catch (e) { console.warn('Sin ventana flotante:', e); }
  if (running) return;
  const needsShare = settings.source !== 'mic' && resolveSysDevice() === DISPLAY;
  if (needsShare && floating) setStatus('Pulsa Empezar en la ventana de subtítulos y elige qué compartir.');
  else start();
});

// Pestañas de Ajustes.
for (const tab of document.querySelectorAll('[data-tab]')) {
  tab.addEventListener('click', () => {
    for (const t of document.querySelectorAll('[data-tab]')) t.setAttribute('aria-selected', String(t === tab));
    for (const panel of document.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== tab.dataset.tab;
  });
}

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
$('dl-srt').addEventListener('click', () => download('subtitulos.srt', transcript.asSrt()));
$('clear').addEventListener('click', () => {
  const b = $('clear');
  if (b.dataset.confirm === 'true') { transcript.clear(); b.dataset.confirm = 'false'; b.textContent = 'Borrar historial'; return; }
  b.dataset.confirm = 'true';
  b.textContent = '¿Seguro? Pulsa otra vez';
  setTimeout(() => { b.dataset.confirm = 'false'; b.textContent = 'Borrar historial'; }, 4000);
});
const showCount = () => { $('count').textContent = transcript.lines.length ? `· ${transcript.lines.length}` : ''; };
transcript.subscribe(showCount);
showCount();
applyFloatLook();

if (!('documentPictureInPicture' in window)) $('float-hint').hidden = false;
// Primera vez (o al pasar a esta versión): con tarjeta gráfica se usa "Rápido y preciso" con Whisper turbo;
// sin ella, solo Moonshine, que va bien con CPU.
async function chooseDefaultEngine() {
  if (!settings.needsEngineDefault) return;
  delete settings.needsEngineDefault;
  let gpu = false;
  try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (e) { /* sin WebGPU */ }
  settings.engine = gpu ? 'hybrid' : 'moonshine';
  if (gpu) settings.model = 'turbo';
  settings.settingsVersion = 4;
  saveSettings();
  ['engine', 'model'].forEach(showSetting);
  showEngine();
}
const engineDefaultReady = chooseDefaultEngine();

// Con GPU disponible, el modelo turbo es el más preciso y va rápido.
if (navigator.gpu && settings.engine === 'whisper' && settings.model !== 'turbo') {
  navigator.gpu.requestAdapter().then((a) => { if (a && settings.model !== 'turbo') $('turbo-hint').hidden = false; }).catch(() => {});
}
if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) $('system-hint').hidden = false;
setStatus('Listo. Pulsa Empezar.');

// Para pruebas automáticas.
window.__ip = { transcript, settings, asr, segmenter, capture, onSamples, onResult, openFloating };
