// Información técnica para el desarrollo (opcional y desactivada de forma predeterminada).
//
// Si la persona lo autoriza en Ajustes, al terminar cada sesión se envía un informe anónimo con el tipo de equipo,
// el navegador, el modelo de reconocimiento elegido y los tiempos medidos (carga, respuesta de cada frase,
// velocidad del modelo). Sirve para saber en qué equipos funciona bien la aplicación y dónde va lenta.
//
// Privacidad: el informe NUNCA incluye audio, texto transcrito, nombres de dispositivos (los micrófonos suelen
// llevar el nombre de su dueño), la dirección de la página, identificadores persistentes ni datos personales.
// Cada informe lleva un número aleatorio propio, distinto en cada envío, solo para no guardarlo dos veces.
// La persona puede ver el informe exacto antes de enviarlo, copiarlo o descargarlo.

import { ui } from './i18n.js';
import { modelBytes } from './data-reset.js';

// Destino de los informes: tabla «informes» del proyecto Supabase «PolKent Projects» (antes Arena Live; plan gratuito,
// compartido con otras aplicaciones de PolKent desde diciembre de 2026). La clave
// publicable es pública por diseño y solo permite AÑADIR informes: no leerlos, cambiarlos ni borrarlos (permisos y
// políticas RLS en docs/supabase-informes.sql). Con ENDPOINT = null no se envía nada: el informe solo puede copiarse
// o descargarse.
const ENDPOINT = {
  url: 'https://rfgkoqkvkixdqcitxqef.supabase.co/rest/v1/informes',
  key: 'sb_publishable_-XMBsiISDvu29AM8rCtR_A_b-ElkQLZ',
};

const STATE_KEY = 'ip.diag.v1'; // { on, model, sent, last, report }
const QUEUE_KEY = 'ip.diag.queue'; // informes pendientes de envío (sin conexión), como máximo MAX_QUEUE
const OPEN_KEY = 'ip.diag.open'; // sesión en curso, por si se cierra la pestaña sin pulsar Detener
const MAX_QUEUE = 10;
const MIN_SESSION_S = 10; // las sesiones más cortas no se envían (se pulsó Empezar por error)

export const canSend = () => !!(ENDPOINT && ENDPOINT.url);

let state = { on: false, model: '', sent: 0, last: 0, report: null };
try { state = { ...state, ...JSON.parse(localStorage.getItem(STATE_KEY) || '{}') }; } catch (e) { /* sin almacenamiento */ }
const saveState = () => { try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch (e) { /* */ } };

let app = { version: '', mobile: false, context: () => ({}) };
let devicePromise = null;
let load = null; // carga de los modelos en esta página
let session = null;
let loadNotes = []; // avisos durante la carga (por ejemplo, el modelo ligero en lugar del elegido)
const listeners = new Set();
const changed = () => listeners.forEach((fn) => fn());

// ---------- Equipo y navegador ----------
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const clip = (t, n = 160) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n);

function osName(hi, ua) {
  const p = hi.platform || '';
  const major = parseInt(hi.platformVersion || '', 10);
  if (p === 'Windows' && hi.platformVersion) {
    if (major >= 13) return 'Windows 11';
    if (major > 0) return 'Windows 10';
    return { '0.1.0': 'Windows 7', '0.2.0': 'Windows 8', '0.3.0': 'Windows 8.1' }[hi.platformVersion] || 'Windows 7/8';
  }
  if ((p === 'macOS' || p === 'Android') && hi.platformVersion) return `${p} ${major}`;
  if (p === 'Chrome OS' || p === 'Chromium OS') return 'ChromeOS';
  let m;
  if ((m = ua.match(/Windows NT (\d+\.\d+)/))) return { '10.0': 'Windows 10/11', '6.3': 'Windows 8.1', '6.2': 'Windows 8', '6.1': 'Windows 7' }[m[1]] || `Windows NT ${m[1]}`;
  if ((m = ua.match(/Android (\d+)/))) return `Android ${m[1]}`;
  if ((m = ua.match(/(?:iPhone|CPU) OS (\d+)/))) return /iPad/.test(ua) ? `iPadOS ${m[1]}` : `iOS ${m[1]}`;
  if (/Macintosh/.test(ua)) return navigator.maxTouchPoints > 1 ? 'iPadOS' : 'macOS';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Linux/.test(ua)) return 'Linux';
  return p || 'Desconocido';
}

function browserName(hi, ua) {
  const brands = hi.fullVersionList || (navigator.userAgentData && navigator.userAgentData.brands) || [];
  const real = brands.filter((b) => !/not.?a.?brand/i.test(b.brand));
  const pick = real.find((b) => b.brand !== 'Chromium') || real[0];
  if (pick) return `${pick.brand.replace(/^Google |^Microsoft /, '')} ${parseInt(pick.version, 10)}`;
  let m;
  if ((m = ua.match(/Edg\/(\d+)/))) return `Edge ${m[1]}`;
  if ((m = ua.match(/OPR\/(\d+)/))) return `Opera ${m[1]}`;
  if ((m = ua.match(/Firefox\/(\d+)/))) return `Firefox ${m[1]}`;
  if ((m = ua.match(/Chrome\/(\d+)/))) return `Chrome ${m[1]}`;
  if ((m = ua.match(/Version\/(\d+).*Safari/))) return `Safari ${m[1]}`;
  return 'Desconocido';
}

// Nombre de la tarjeta gráfica que informa WebGL (por ejemplo «ANGLE (AMD, AMD Radeon RX 9070 …)»).
function webglRenderer() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return clip(name, 140);
  } catch (e) { return ''; }
}

async function webgpuInfo() {
  if (!navigator.gpu) return null;
  try {
    // Algunos controladores antiguos no responden: se espera 3 s como máximo.
    const a = await Promise.race([navigator.gpu.requestAdapter(), new Promise((r) => setTimeout(() => r(null), 3000))]);
    if (!a) return { disponible: false };
    let info = a.info || null;
    if (!info && a.requestAdapterInfo) { try { info = await a.requestAdapterInfo(); } catch (e) { /* */ } }
    info = info || {};
    return {
      disponible: true,
      fabricante: clip(info.vendor, 40), arquitectura: clip(info.architecture, 40), descripcion: clip(info.description, 80),
      emulada: !!(a.isFallbackAdapter || info.isFallbackAdapter), f16: a.features.has('shader-f16'),
    };
  } catch (e) { return { disponible: false }; }
}

function deviceInfo() {
  if (!devicePromise) {
    devicePromise = (async () => {
      const ua = navigator.userAgent || '';
      let hi = {};
      try {
        if (navigator.userAgentData) {
          hi = { platform: navigator.userAgentData.platform };
          if (navigator.userAgentData.getHighEntropyValues) {
            hi = { ...hi, ...await navigator.userAgentData.getHighEntropyValues(['platformVersion', 'architecture', 'bitness', 'model', 'fullVersionList']) };
          }
        }
      } catch (e) { /* no disponible */ }
      return {
        sistema: osName(hi, ua),
        arquitectura: hi.architecture ? `${hi.architecture}${hi.bitness ? '-' + hi.bitness : ''}` : '',
        navegador: browserName(hi, ua),
        movil: app.mobile,
        // Modelo que informa el navegador (solo Android, por ejemplo «Pixel 7»).
        modelo: clip(hi.model, 60),
        nucleos: navigator.hardwareConcurrency || 0,
        // El navegador redondea la memoria (como máximo 8 GB) para no identificar el equipo.
        memoria_gb: navigator.deviceMemory || null,
        grafica: webglRenderer(),
        webgpu: await webgpuInfo(),
        varios_hilos: !!globalThis.crossOriginIsolated,
      };
    })();
  }
  return devicePromise;
}

// ---------- Mediciones ----------
const pct = (arr, p) => {
  if (!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const stats = (arr) => (arr.length ? { n: arr.length, mediana: Math.round(pct(arr, 0.5)), p90: Math.round(pct(arr, 0.9)), max: Math.round(Math.max(...arr)) } : null);
const now = () => performance.now();

function setup(c) {
  return {
    perfil: c.engine || '', fuente: c.source || '', audio_sistema: c.systemVia || '', idioma: c.lang || '',
    reduccion_ruido: !!c.denoise, historial: c.history || '', texto_en_vivo: !!c.live,
  };
}

function engineStats(c) {
  const out = {};
  for (const [k, e] of Object.entries(c.engines || {})) {
    if (!e) continue;
    out[k] = {
      dispositivo: e.device || '', ...(e.threads ? { hilos: e.threads } : {}),
      ...(e.rtf != null ? { rtf: r2(e.rtf) } : {}),
      ...(e.warmMs ? { prueba_ms: Math.round(e.warmMs) } : {}),
    };
  }
  return out;
}

function safeError(err) {
  const name = err && err.name && err.name !== 'Error' ? err.name : '';
  let msg = clip((err && err.message) || err, 200)
    // Por precaución: sin direcciones web completas ni rutas locales.
    .replace(/https?:\/\/([^/\s]+)[^\s)]*/g, '$1').replace(/[A-Z]:\\[^\s]*/g, '[ruta]');
  if (err && err.download) msg = `descarga: ${clip(err.download.reason, 120)} ${clip(err.download.file, 60)} ${clip(err.download.host, 40)}`.trim();
  return name ? `${name}: ${msg}` : msg;
}

function newId() {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* */ }
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function buildReport(kind, extra = {}) {
  const c = app.context() || {};
  const device = await deviceInfo();
  const userModel = clip(state.model, 60);
  return {
    id: newId(),
    version: app.version,
    tipo: kind,
    fecha: new Date().toISOString().slice(0, 10),
    equipo: { ...device, ...(userModel ? { modelo_indicado: userModel } : {}) },
    configuracion: setup(c),
    ...(load ? { carga: { ...load } } : {}),
    motores: engineStats(c),
    ...extra,
  };
}

// ---------- Envío ----------
function readQueue() { try { const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); return Array.isArray(q) ? q : []; } catch (e) { return []; } }
function writeQueue(q) { try { if (q.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-MAX_QUEUE))); else localStorage.removeItem(QUEUE_KEY); } catch (e) { /* */ } }

async function post(report) {
  const res = await fetch(ENDPOINT.url, {
    method: 'POST',
    headers: { apikey: ENDPOINT.key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ id: report.id, version: report.version, tipo: report.tipo, informe: report }),
    credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
  });
  // Un informe que el servidor no admite (formato o tamaño) no se reintenta: bloquearía a todos los siguientes.
  if (!res.ok && res.status !== 409) throw Object.assign(new Error(`código ${res.status}`), { rejected: [400, 413, 415, 422].includes(res.status) });
}

async function deliver(report) {
  state.report = report;
  saveState();
  changed();
  if (!state.on || !canSend()) return;
  try {
    await post(report);
    state.sent++; state.last = Date.now();
    saveState();
    flushQueue();
  } catch (e) {
    console.info('Informe técnico pendiente de envío:', e.message || e);
    if (!e.rejected) writeQueue([...readQueue(), report]);
  }
  changed();
}

let flushing = false;
async function flushQueue() {
  if (flushing || !state.on || !canSend()) return;
  flushing = true;
  try {
    for (let q = readQueue(); q.length && state.on; q = readQueue()) {
      const report = q[0];
      let ok = true;
      try { await post(report); } catch (e) { if (!e.rejected) break; ok = false; }
      // Se vuelve a leer la cola: mientras se enviaba pudo añadirse otro informe.
      writeQueue(readQueue().filter((x) => x.id !== report.id));
      if (ok) { state.sent++; state.last = Date.now(); }
      saveState();
    }
  } finally { flushing = false; changed(); }
}

// Una sesión que quedó abierta (se cerró la pestaña o el navegador sin pulsar Detener) se envía en la próxima visita.
function recoverOpenSession() {
  let open = null;
  try { open = JSON.parse(localStorage.getItem(OPEN_KEY) || 'null'); localStorage.removeItem(OPEN_KEY); } catch (e) { /* */ }
  if (!open || !state.on) return;
  writeQueue([...readQueue(), open]);
}

// ---------- API para la aplicación ----------
export const diag = {
  get on() { return state.on; },
  get model() { return state.model; },
  get sent() { return state.sent; },
  get lastSent() { return state.last; },
  get lastReport() { return state.report; },
  pending() { return readQueue().length; },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  init({ version = '', mobile = false, context } = {}) {
    app = { version, mobile, context: context || (() => ({})) };
    recoverOpenSession();
    if (state.on) setTimeout(flushQueue, 5000);
  },
  setOn(on) {
    state.on = !!on;
    if (!state.on) { writeQueue([]); try { localStorage.removeItem(OPEN_KEY); } catch (e) { /* */ } }
    saveState();
    changed();
    if (state.on) flushQueue();
  },
  setModel(text) { state.model = clip(text, 60); saveState(); },

  // Carga de los modelos al pulsar Empezar.
  async loadStart() {
    if (!state.on) return;
    this._load = { at: now(), bytes: await modelBytes().catch(() => 0) };
  },
  async loadEnd(info = {}) {
    if (!state.on || !this._load) return;
    const t = this._load; this._load = null;
    const after = await modelBytes().catch(() => 0);
    load = { segundos: r1((now() - t.at) / 1000), descargado_mb: Math.max(0, Math.round((after - t.bytes) / 1048576)), ...info };
  },
  // Falló la carga del modelo o la captura del audio: se envía un informe de error enseguida.
  async failed(stage, err) {
    if (!state.on) return;
    const at = this._load ? this._load.at : null;
    this._load = null;
    const notes = loadNotes; loadNotes = [];
    deliver(await buildReport('error', { error: { etapa: stage, detalle: safeError(err), ...(at ? { tras_segundos: r1((now() - at) / 1000) } : {}), ...(notes.length ? { avisos: notes } : {}) } }));
  },
  // Un aviso sin interrupción (por ejemplo, la tarjeta gráfica se desactiva por lenta). Se añade a la sesión.
  note(kind, detail = '') {
    if (!state.on) return;
    const list = session ? session.avisos : loadNotes;
    if (list.length < 12) list.push(clip(`${kind}${detail ? ': ' + detail : ''}`, 160));
  },
  error(err) {
    if (!session) return;
    session.errores++;
    if (session.detalles.length < 5) session.detalles.push(safeError(err));
  },
  // Corrección con la tarjeta gráfica lista (perfil con GPU): tiempo desde Empezar.
  gpuReady(info = {}) {
    if (!session) return;
    session.gpu = { lista_tras_s: r1((now() - session.at) / 1000), ...info };
  },

  sessionStart() {
    if (!state.on) { session = null; return; }
    session = { at: now(), wall: Date.now(), frases: 0, vacias: 0, voz: 0, lat: [], corr: [], lag: 0, errores: 0, detalles: [], avisos: loadNotes, gpu: null, saved: 0 };
    loadNotes = [];
  },
  // Frase final mostrada: m = { ms, seconds, corrMs, text }. lag: retraso del modelo respecto al audio (s).
  phrase(m, lag = 0) {
    if (!session) return;
    if (m.text === '' || m.failed) session.vacias++; else session.frases++;
    if (m.seconds) session.voz += m.seconds;
    if (m.ms >= 0 && session.lat.length < 5000) session.lat.push(m.ms);
    if (m.corrMs && session.corr.length < 5000) session.corr.push(m.corrMs);
    if (lag > session.lag) session.lag = lag;
    // Copia de la sesión cada 30 s por si se cierra la pestaña sin pulsar Detener.
    if (now() - session.saved > 30000) {
      session.saved = now();
      this._snapshot('cerrada');
    }
  },
  async _snapshot(end) {
    if (!session) return;
    const s = session;
    const r = await buildReport('sesion', { sesion: this._summary(s, end) });
    if (session === s) { try { localStorage.setItem(OPEN_KEY, JSON.stringify(r)); } catch (e) { /* */ } }
  },
  _summary(s, end) {
    const c = app.context() || {};
    return {
      minutos: r1((now() - s.at) / 60000),
      frases: s.frases, frases_vacias: s.vacias, minutos_de_voz: r1(s.voz / 60),
      // Tiempo desde que termina una frase hasta que se muestra su versión final.
      respuesta_ms: stats(s.lat),
      correccion_gpu_ms: stats(s.corr),
      retraso_max_s: r1(s.lag),
      tarjeta_grafica: c.corrector ? { estado: c.corrector.state, ...(c.corrector.why ? { motivo: clip(c.corrector.why, 80) } : {}), ...(s.gpu || {}) } : undefined,
      ...(c.whisperShare != null ? { frases_con_whisper: r2(c.whisperShare) } : {}),
      errores: s.errores, ...(s.detalles.length ? { detalles: s.detalles } : {}),
      ...(s.avisos.length ? { avisos: s.avisos } : {}),
      fin: end,
    };
  },
  async sessionEnd(end = 'detener') {
    const s = session;
    session = null;
    try { localStorage.removeItem(OPEN_KEY); } catch (e) { /* */ }
    if (!s || !state.on || (now() - s.at) / 1000 < MIN_SESSION_S) return;
    deliver(await buildReport('sesion', { sesion: this._summary(s, end) }));
  },

  // Vista previa con los datos de este equipo, para mostrar qué se comparte antes de activar la opción.
  async preview() {
    if (state.report) return state.report;
    return buildReport('ejemplo', { nota: ui('Ejemplo con los datos de este equipo. Tras usar la aplicación se añaden los tiempos de carga y de respuesta.') });
  },
  clearLocal() { writeQueue([]); try { localStorage.removeItem(OPEN_KEY); } catch (e) { /* */ } state.report = null; saveState(); changed(); },
};
