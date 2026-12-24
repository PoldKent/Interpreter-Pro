// Captura de audio (micrófono, sistema o pestaña) a 16 kHz y corte en frases con un detector de voz por energía.

import { ui } from './i18n.js';
import { NATIVE, isNative } from './native-audio.js';
import { Leveler } from './level.js';

const SR = 16000;
export const DISPLAY = 'display';
export { NATIVE, isNative };

// Entradas que en realidad traen el sonido del sistema, de la preferida a la menos conveniente.
// Un cable virtual (VB-Cable) va primero: si está instalado, es porque se usa para capturar los altavoces.
const LOOPBACK = [
  /cable-[a-d] output|cable [a-d] output|cable output|vb-audio|virtual cable/i,
  /voicemeeter (aux )?out/i,
  /stereo mix|mezcla est[eé]reo|mixage st[eé]r[eé]o|what u hear|wave out mix|loopback|^monitor of /i,
];
// Cable virtual: necesita que Windows envíe el sonido a «CABLE Input».
export function isCable(label) {
  return loopbackRank(label) === 0;
}
// Nombre del dispositivo como lo muestra Windows: sin el prefijo que añade el navegador a los predeterminados
// («Predeterminado - », «Comunicaciones - ») ni el código USB del final («(046d:0a8f)»).
export function deviceName(label) {
  return String(label || '')
    .replace(/^(communications|comunicaciones|default|predeterminado|predeterminada)\s*-\s*/i, '')
    .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '')
    .trim();
}
export function loopbackRank(label) {
  const i = LOOPBACK.findIndex((re) => re.test(label || ''));
  return i < 0 ? -1 : i;
}
const FRAME = 480; // 30 ms

// Reducción de ruido con RNNoise (la misma tecnología de NoiseClear), en WebAssembly: para el micrófono y, si se
// activa, también para el sonido del equipo (cada fuente con su propio filtro, ~2 % de un núcleo cada uno).
// RNNoise trabaja a 48 kHz, así que las fuentes que se limpian pasan por un contexto de audio propio a esa frecuencia
// y el resultado entra después en el contexto de 16 kHz de la transcripción.
const NS_BASE = new URL('../vendor/noise-suppressor/', import.meta.url);
const NS_ID = '@sapphi-red/web-noise-suppressor/rnnoise';
let nsWasm = null;
async function rnnoiseWasm() {
  if (!nsWasm) {
    const simd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
    nsWasm = fetch(new URL(simd ? 'rnnoise_simd.wasm' : 'rnnoise.wasm', NS_BASE)).then((r) => {
      if (!r.ok) throw new Error(ui('No se pudo cargar la reducción de ruido.'));
      return r.arrayBuffer();
    }).catch((e) => { nsWasm = null; throw e; });
  }
  return nsWasm;
}

// Limpia un audio ya grabado (Float32 mono a 16 kHz) con el mismo filtro RNNoise que la captura en directo, para la
// prueba de precisión. Se pasa a 48 kHz, se filtra y se vuelve a 16 kHz con el remuestreo del navegador.
// El filtro carga su WebAssembly en segundo plano y hasta entonces no deja pasar nada; un contexto sin conexión
// renderiza más rápido que eso, así que se detiene al principio hasta que el filtro está listo (prueba: con audio de
// entrada, a la salida tiene que haber sonido).
export async function denoiseSamples(samples) {
  const wasmBinary = await rnnoiseWasm();
  const LEAD = 4800; // 0,1 s a 48 kHz antes de que empiece el audio
  const ctx = new OfflineAudioContext(1, samples.length * 3 + LEAD, 48000);
  await ctx.audioWorklet.addModule(new URL('rnnoise-worklet.js', NS_BASE).href);
  const buf = ctx.createBuffer(1, samples.length, SR);
  buf.copyToChannel(samples, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const node = new AudioWorkletNode(ctx, NS_ID, { processorOptions: { maxChannels: 1, wasmBinary } });
  src.connect(node);
  node.connect(ctx.destination);
  src.start(LEAD / 48000);
  const t = 1024 / 48000;
  ctx.suspend(t).then(() => setTimeout(() => ctx.resume(), 1500));
  const clean = await ctx.startRendering();
  try { node.port.postMessage('destroy'); } catch (e) { /* */ }
  const out48 = clean.getChannelData(0).subarray(LEAD);
  let eIn = 0, eOut = 0;
  for (let i = 0; i < samples.length; i++) eIn += samples[i] * samples[i];
  for (let i = 0; i < out48.length; i += 3) eOut += out48[i] * out48[i];
  if (eIn > 0 && eOut < eIn * 1e-6) throw new Error(ui('el filtro de ruido no llegó a cargarse'));
  const back = new OfflineAudioContext(1, samples.length, SR);
  const b48 = back.createBuffer(1, out48.length, 48000);
  b48.copyToChannel(out48, 0);
  const s2 = back.createBufferSource();
  s2.buffer = b48;
  s2.connect(back.destination);
  s2.start();
  return (await back.startRendering()).getChannelData(0).slice();
}

// Una entrada por fuente. Con dos (micrófono y sonido del equipo) se iguala su volumen antes de sumarlas (js/level.js).
const WORKLET_SRC = `
const Leveler = ${Leveler.toString()};
class Tap extends AudioWorkletProcessor {
  constructor(o) {
    super();
    this.sys = o.processorOptions.sys; this.wait = 0;
    this.buf = new Float32Array(1600); this.n = 0;
    this.lev = null; this.mono = [];
  }
  process(inputs) {
    const live = inputs.find((ch) => ch && ch.length);
    if (!live) return true;
    const len = live[0].length;
    if (!this.lev || this.out.length !== len) {
      if (!this.lev) this.lev = new Leveler(inputs.length, sampleRate, this.sys);
      this.out = new Float32Array(len);
      this.mono = inputs.map(() => new Float32Array(len));
    }
    const chans = inputs.map((ch, k) => {
      if (!ch || !ch.length) return null;
      if (ch.length === 1) return ch[0];
      const m = this.mono[k];
      for (let i = 0; i < len; i++) {
        let v = 0;
        for (let c = 0; c < ch.length; c++) v += ch[c][i];
        m[i] = v / ch.length;
      }
      return m;
    });
    const a = this.lev.mix(chans, len, this.out);
    if ((this.wait += len) > sampleRate * 3) { // para Información técnica
      this.wait = 0;
      const s = this.lev.src[this.sys];
      this.port.postMessage({ echo: this.lev.echoOn, sys: s && s.heard >= 5 ? { level: s.level, gain: s.gain } : null });
    }
    for (let i = 0; i < len; i++) {
      this.buf[this.n++] = a[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('tap', Tap);
`;

// Compartir la pantalla con sonido (getDisplayMedia). Chrome 111 o posterior solo abre el selector durante unos
// segundos después de un clic, así que debe llamarse dentro del clic y antes de cargar los modelos.
// Si falla, el error (ShareError) indica el motivo en `reason` para que la guía explique qué corregir:
// cancel (se cerró el selector), window/tab/noaudio (se compartió sin sonido), blocked (el sistema lo impidió),
// gesture (el navegador no abrió el selector), unsupported (el navegador no lo permite).
export function shareFail(reason, cause) {
  const e = new Error(ui('No se compartió el audio del sistema.'));
  e.name = 'ShareError';
  e.reason = reason;
  if (cause) e.cause = cause;
  return e;
}
export async function requestDisplayAudio(win = null) {
  const ask = (nav) => nav.mediaDevices.getDisplayMedia({
    // «Toda la pantalla» es la opción que comparte el sonido de todo el sistema en Windows. La imagen no se usa:
    // se pide pequeña y a 1 imagen por segundo para no gastar procesador (importante en el Zenbook).
    video: { displaySurface: 'monitor', frameRate: { max: 1 }, width: { max: 640 }, height: { max: 360 } },
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    systemAudio: 'include', windowAudio: 'system', selfBrowserSurface: 'exclude', monitorTypeSurfaces: 'include',
  });
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) throw shareFail('unsupported');
  let s;
  try {
    try { s = await ask(navigator); } catch (err) {
      // Desde la ventana flotante en Chrome anterior a 126, el clic solo cuenta en esa ventana: se pide desde ella.
      if (!(err && err.name === 'InvalidStateError' && win && win !== window && win.navigator.mediaDevices)) throw err;
      s = await ask(win.navigator);
    }
  } catch (err) {
    const n = err && err.name;
    const msg = (err && err.message) || '';
    throw shareFail(n === 'NotAllowedError' ? (/system/i.test(msg) ? 'blocked' : 'cancel')
      : n === 'InvalidStateError' ? 'gesture'
      : n === 'NotSupportedError' || n === 'TypeError' ? 'unsupported' : 'other', err);
  }
  const v = s.getVideoTracks()[0];
  const surface = (v && v.getSettings && v.getSettings().displaySurface) || '';
  if (!s.getAudioTracks().length) {
    s.getTracks().forEach((t) => t.stop());
    throw shareFail(surface === 'window' ? 'window' : surface === 'browser' ? 'tab' : 'noaudio');
  }
  return s;
}

export class AudioCapture {
  constructor(onSamples) {
    this.onSamples = onSamples;
    this.streams = [];
    this.ctx = null;
    this.meters = {}; // { mic: AnalyserNode, system: AnalyserNode }
    this.micLabel = '';
    this._buf = new Float32Array(512);
    this.native = null; // NativeAudio: altavoces de Windows a través del programa para Windows
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.wake(); });
  }

  // El sistema puede suspender el audio (el equipo entró en reposo, una llamada en el iPhone): se reanuda solo.
  wake() {
    if (this.held) return;
    for (const c of [this.ctx, this.nsCtx]) if (c && c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => {});
  }

  // Crea y activa el contexto de audio dentro del clic del usuario. Safari en iPhone y iPad solo permite
  // activar el audio durante el gesto; después de descargar el modelo ya sería tarde.
  prime(denoise = false) {
    if (denoise && !(this.primedNs && this.primedNs.state !== 'closed')) {
      try { this.primedNs = new AudioContext({ sampleRate: 48000 }); this.primedNs.resume().catch(() => {}); } catch (e) { this.primedNs = null; }
    }
    if (this.primed && this.primed.state !== 'closed') { this.primed.resume().catch(() => {}); return; }
    try { this.primed = new AudioContext({ sampleRate: SR }); } catch (e) {
      try { this.primed = new AudioContext(); } catch (e2) { this.primed = null; return; }
    }
    this.primed.resume().catch(() => {});
  }

  // Pausa de la sesión: las fuentes siguen abiertas pero en silencio, y el audio deja de procesarse (sin gasto).
  hold(on) {
    this.held = on;
    for (const s of this.streams) for (const t of s.getTracks()) t.enabled = !on;
    if (!on) { this.wake(); return; }
    for (const c of [this.ctx, this.nsCtx]) if (c && c.state === 'running') c.suspend().catch(() => {});
  }

  // Nivel actual (0..1) de cada fuente, para mostrar que se está escuchando.
  levels() {
    const out = {};
    for (const [k, a] of Object.entries(this.meters)) {
      a.getFloatTimeDomainData(this._buf);
      let sum = 0;
      for (let i = 0; i < this._buf.length; i++) sum += this._buf[i] * this._buf[i];
      out[k] = Math.min(1, Math.sqrt(sum / this._buf.length) * 6);
    }
    return out;
  }

  // sysDeviceId: entrada que trae el sonido de los altavoces (Mezcla estéreo, CABLE Output, VoiceMeeter…).
  // Con DISPLAY se usa "compartir pantalla", que queda como último recurso.
  // denoise: limpiar el micrófono; denoiseSys: limpiar también el sonido del equipo (ruido y, en parte, música).
  async start(source, micDeviceId = '', sysDeviceId = DISPLAY, { denoise = false, denoiseSys = false, display = null } = {}) {
    const streams = [];
    this.denoised = false;
    this.sysDenoised = false;
    this.micLabel = '';
    try {
      await this.open(streams, source, micDeviceId, sysDeviceId, { denoise, denoiseSys, display });
    } catch (err) {
      // Si falla la segunda fuente (por ejemplo, el cable virtual se desconectó), se libera la que ya se abrió:
      // si no, el navegador seguiría mostrando el micrófono en uso.
      streams.forEach((x) => x.stream.getTracks().forEach((t) => t.stop()));
      if (display) display.getTracks().forEach((t) => t.stop());
      this.closeDenoise();
      if (this.native) this.native.close();
      throw err;
    }
    this.streams = streams.map((x) => x.stream);

    // Chrome remuestrea a 16 kHz por nosotros. Firefox puede negarse a mezclar frecuencias distintas:
    // en ese caso usamos la frecuencia del sistema y reducimos a 16 kHz aquí.
    try {
      await this.build(streams, SR);
    } catch (e) {
      if (this.ctx) this.ctx.close();
      await this.build(streams, undefined);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.ctx.onstatechange = () => this.wake();
    if (this.nsCtx) this.nsCtx.onstatechange = () => this.wake();
    // El contexto de 48 kHz que se preparó en el clic y al final no hizo falta (por ejemplo, con un cable virtual).
    if (this.primedNs) { this.primedNs.close().catch(() => {}); this.primedNs = null; }
  }

  // Abre las fuentes pedidas y las añade a `streams` (micrófono y sonido del equipo).
  async open(streams, source, micDeviceId, sysDeviceId, { denoise, denoiseSys, display }) {
    if (source === 'mic' || source === 'both') {
      // Si el dispositivo elegido ya no existe (desconectado, o sin «comunicaciones» en este navegador),
      // se usa el micrófono predeterminado.
      const ask = (clean) => navigator.mediaDevices.getUserMedia({
        audio: {
          // Con la reducción de ruido propia se desactiva la del navegador para no procesar dos veces.
          echoCancellation: clean, noiseSuppression: clean && !denoise, autoGainControl: clean, channelCount: 1,
          ...(micDeviceId ? { deviceId: { exact: micDeviceId } } : {}),
        },
      }).catch((err) => {
        if (!micDeviceId || !['OverconstrainedError', 'NotFoundError'].includes(err && err.name)) throw err;
        micDeviceId = '';
        return ask(clean);
      });
      let mic = await ask(true);
      const label = (mic.getAudioTracks()[0] || {}).label || '';
      // Un cable virtual (VB-Cable, VoiceMeeter, Mezcla estéreo) ya trae el audio limpio o es el del sistema:
      // el filtro de ruido y el control de volumen del navegador lo empeoran y borran las pausas.
      if (/cable|voicemeeter|vb-audio|stereo mix|mezcla est/i.test(label)) {
        mic.getTracks().forEach((t) => t.stop());
        mic = await ask(false);
      }
      this.micLabel = deviceName(label);
      const entry = { kind: 'mic', stream: mic };
      // Un cable virtual ya trae audio limpio o del sistema: solo se limpia un micrófono real.
      if (denoise && !/cable|voicemeeter|vb-audio|stereo mix|mezcla est/i.test(label)) {
        try { entry.feed = await this.denoiseStream(mic); this.denoised = true; } catch (e) { console.warn('Sin reducción de ruido:', e); }
      }
      streams.push(entry);
    }
    this.sysLabel = '';
    if ((source === 'system' || source === 'both') && isNative(sysDeviceId)) {
      // Los altavoces de Windows, directamente, a través del programa para Windows (js/native-audio.js).
      if (!this.native || !this.native.available) throw new Error(ui('Los altavoces de Windows solo se pueden escuchar directamente desde el programa Interpreter Pro para Windows.'));
      const s = await this.native.open(sysDeviceId);
      this.sysLabel = this.native.label;
      streams.push({ kind: 'system', stream: s });
    } else if ((source === 'system' || source === 'both') && sysDeviceId && sysDeviceId !== DISPLAY) {
      if (source === 'both' && sysDeviceId === micDeviceId) {
        throw new Error(ui('El micrófono y el audio del sistema corresponden al mismo dispositivo. Seleccione otro en Ajustes.'));
      }
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: sysDeviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
      this.sysLabel = deviceName((s.getAudioTracks()[0] || {}).label);
      streams.push({ kind: 'system', stream: s });
    } else if (source === 'system' || source === 'both') {
      // La pantalla ya se compartió en el clic del usuario (ver requestDisplayAudio); si no, se pide ahora.
      let s = display;
      display = null;
      if (s && !s.getAudioTracks().some((t) => t.readyState === 'live')) {
        s.getTracks().forEach((t) => t.stop());
        throw shareFail('ended');
      }
      if (!s) s = await requestDisplayAudio();
      streams.push({ kind: 'system', stream: s });
    }
    // Una pantalla compartida que al final no se usa (por ejemplo, se eligió un cable virtual) se libera.
    if (display) display.getTracks().forEach((t) => t.stop());
    // Sonido del equipo con reducción de ruido (venga de un cable virtual, de compartir la pantalla o del programa
    // para Windows). Si el filtro no se puede cargar, se sigue sin él.
    const sys = streams.find((x) => x.kind === 'system');
    if (sys && denoiseSys) {
      try { sys.feed = await this.denoiseStream(sys.stream); this.sysDenoised = true; } catch (e) { console.warn('Sin reducción de ruido en el sonido del equipo:', e); }
    }
  }

  // Devuelve un MediaStream con la fuente ya limpia (RNNoise a 48 kHz). El micrófono y el sonido del equipo
  // comparten el contexto de 48 kHz, cada uno con su propio filtro (RNNoise guarda el estado de cada señal).
  async denoiseStream(stream) {
    const wasmBinary = await rnnoiseWasm();
    if (!this.nsCtx || this.nsCtx.state === 'closed') {
      const p = this.primedNs;
      this.primedNs = null;
      this.nsCtx = p && p.state !== 'closed' ? p : new AudioContext({ sampleRate: 48000 });
      this.nsReady = this.nsCtx.audioWorklet.addModule(new URL('rnnoise-worklet.js', NS_BASE).href);
    }
    const nctx = this.nsCtx;
    await this.nsReady;
    const src = nctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    const node = new AudioWorkletNode(nctx, NS_ID, { processorOptions: { maxChannels: 1, wasmBinary } });
    const dest = nctx.createMediaStreamDestination();
    src.connect(node);
    node.connect(dest);
    if (nctx.state === 'suspended') await nctx.resume();
    (this.nsNodes || (this.nsNodes = [])).push(node);
    return dest.stream;
  }

  closeDenoise() {
    for (const n of this.nsNodes || []) { try { n.port.postMessage('destroy'); } catch (e) { /* */ } }
    this.nsNodes = [];
    if (this.nsCtx) { this.nsCtx.close().catch(() => {}); this.nsCtx = null; this.nsReady = null; }
  }

  async build(streams, rate) {
    const p = this.primed;
    this.primed = null;
    if (p && p.state !== 'closed' && (!rate || p.sampleRate === rate)) this.ctx = p;
    else {
      if (p && p.state !== 'closed') p.close();
      this.ctx = rate ? new AudioContext({ sampleRate: rate }) : new AudioContext();
    }
    const ratio = this.ctx.sampleRate / SR;
    const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
    await this.ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const tap = new AudioWorkletNode(this.ctx, 'tap', { numberOfInputs: streams.length, numberOfOutputs: 0, processorOptions: { sys: streams.findIndex((x) => x.kind === 'system') } });
    this.signal = {}; // echo: el micrófono también oye los altavoces; sys: volumen de voz del equipo y cuánto se sube (js/level.js)
    tap.port.onmessage = (e) => {
      if (e.data instanceof Float32Array) this.onSamples(ratio === 1 ? e.data : downsample(e.data, ratio)); else this.signal = e.data;
    };
    this.meters = {};
    this.raw = {};
    for (const [k, { kind, stream: s, feed }] of streams.entries()) {
      this.raw[kind] = s;
      const audioOnly = new MediaStream((feed || s).getAudioTracks());
      const src = this.ctx.createMediaStreamSource(audioOnly);
      src.connect(tap, 0, k);
      const an = this.ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      this.meters[kind] = an;
      // Solo nos importan las pistas de audio: la de vídeo de "compartir pantalla" puede terminar sola.
      // Si una fuente se corta, la otra sigue; solo avisamos para parar si ya no queda ninguna.
      s.getAudioTracks().forEach((t) => t.addEventListener('ended', () => {
        delete this.meters[kind];
        const alive = this.streams.some((st) => st.getAudioTracks().some((a) => a.readyState === 'live'));
        if (this.onSourceEnded) this.onSourceEnded(kind, t.label, alive);
      }));
    }
  }

  // Audio original (sin reducción de ruido) para la copia de respaldo del modo Manual: con las dos fuentes,
  // estéreo con el micrófono a la izquierda y el sistema a la derecha, para poder separarlas después.
  recordStream() {
    const kinds = Object.keys(this.raw || {}).filter((k) => this.raw[k].getAudioTracks().length);
    if (!this.ctx || !kinds.length) return null;
    const stereo = kinds.length > 1;
    const dest = this.ctx.createMediaStreamDestination();
    dest.channelCount = stereo ? 2 : 1;
    const srcOf = (k) => this.ctx.createMediaStreamSource(new MediaStream(this.raw[k].getAudioTracks()));
    if (stereo) {
      const merger = this.ctx.createChannelMerger(2);
      for (const k of kinds) srcOf(k).connect(merger, 0, k === 'mic' ? 0 : 1);
      merger.connect(dest);
    } else srcOf(kinds[0]).connect(dest);
    return { stream: dest.stream, stereo, sources: kinds };
  }

  stop() {
    this.held = false;
    this.raw = {};
    this.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    this.streams = [];
    if (this.ctx) { this.ctx.close(); this.ctx = null; }
    this.closeDenoise();
    if (this.native) this.native.close();
    this.meters = {};
  }
}

function downsample(input, ratio) {
  const n = Math.floor(input.length / ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let k = a; k < b; k++) sum += input[k];
    out[i] = sum / Math.max(1, b - a);
  }
  return out;
}

// Frase que se mantiene abierta mientras se dicta un dato (Segmenter.hold), en cuadros de 30 ms: 1,2 s de silencio para
// cerrarla y 15 s como máximo.
const HOLD_SILENCE = 40, HOLD_MAX = 500;

// Corta el audio en frases: empieza al detectar voz y termina tras una pausa o al llegar al máximo de duración.
// El ruido de fondo se mide como el nivel más bajo de los últimos ~4 s (percentil 15), también mientras hay voz,
// para que con música, un vídeo o el ruido de un cable virtual se sigan detectando las pausas al hablar.
export class Segmenter {
  constructor(opts) {
    this.set(opts);
    this.hist = []; // RMS de los últimos ~4 s
    this.floor = 0.003;
    this.pending = new Float32Array(0);
    this.pre = []; // ~300 ms antes de la voz
    this.seg = null; // { id, chunks:[], rms:[], length, silence, voiced, peak }
    this.nextId = 1;
    this.level = 0;
    this.n = 0;
    // Mientras se dicta un correo, un teléfono o una dirección, las pausas entre grupos de cifras no cierran la frase:
    // hacen falta HOLD_SILENCE de silencio y admite hasta HOLD_MAX (lo activa la aplicación, ver js/dictation.js).
    this.hold = false;
    this.total = 0; // muestras analizadas desde el principio (para situar cada frase en el tiempo)
  }

  set({ silenceMs = 700, minSeconds = 4, longPauseMs = 1400, maxSeconds = 15, sensitivity = 5 } = {}) {
    this.silenceFrames = Math.max(5, Math.round(silenceMs / 30));
    this.longPauseFrames = Math.max(this.silenceFrames, Math.round(longPauseMs / 30));
    this.minFrames = Math.round((minSeconds * SR) / FRAME);
    this.maxFrames = Math.max(this.minFrames + 1, Math.round((maxSeconds * SR) / FRAME));
    // Sensibilidad 1..10: más alta = detecta voz más baja.
    this.ratio = 6 - sensitivity * 0.45; // 1..10 -> 5.55..1.5
    this.minAbs = 0.012 - sensitivity * 0.001; // 0.011..0.002
  }

  updateFloor(rms) {
    this.hist.push(rms);
    if (this.hist.length > 133) this.hist.shift();
    if (++this.n % 10 === 0 && this.hist.length >= 20) {
      const sorted = this.hist.slice().sort((a, b) => a - b);
      this.floor = Math.max(1e-4, sorted[Math.floor(sorted.length * 0.15)]);
    }
  }

  newSeg(chunks, rmsList) {
    // start/end: posición en muestras desde que se creó el detector (end se fija al cerrar la frase).
    const seg = { id: this.nextId++, chunks, rms: rmsList, length: chunks.length * FRAME, silence: 0, voiced: 0, peak: 0, start: this.total - chunks.length * FRAME, end: 0 };
    for (const r of rmsList) if (r > this.thr()) { seg.voiced++; seg.peak = Math.max(seg.peak, r); }
    return seg;
  }

  thr() { return Math.max(this.floor * this.ratio, this.minAbs); }

  // Devuelve eventos: { type:'start'|'grow'|'end', seg }
  push(samples) {
    const events = [];
    let data = samples;
    if (this.pending.length) {
      data = new Float32Array(this.pending.length + samples.length);
      data.set(this.pending); data.set(samples, this.pending.length);
    }
    let i = 0;
    for (; i + FRAME <= data.length; i += FRAME) {
      const f = data.subarray(i, i + FRAME);
      this.total += FRAME;
      let sum = 0;
      for (let k = 0; k < f.length; k++) sum += f[k] * f[k];
      const rms = Math.sqrt(sum / f.length);
      this.level = rms;
      this.updateFloor(rms);
      const voiced = rms > this.thr();
      const copy = f.slice(0);

      if (!this.seg) {
        this.pre.push([copy, rms]);
        if (this.pre.length > 10) this.pre.shift();
        if (voiced) {
          this.seg = this.newSeg(this.pre.map((x) => x[0]), this.pre.map((x) => x[1]));
          this.pre = [];
          events.push({ type: 'start', seg: this.seg });
        }
      } else {
        const s = this.seg;
        s.chunks.push(copy); s.rms.push(rms);
        s.length += FRAME;
        if (voiced) { s.silence = 0; s.voiced++; s.peak = Math.max(s.peak, rms); } else s.silence++;
        // Una pausa corta cierra la frase solo si ya dura lo mínimo; una pausa larga la cierra siempre.
        const enough = s.chunks.length - s.silence >= this.minFrames;
        const hold = this.hold && s.chunks.length < HOLD_MAX;
        if (hold ? s.silence >= HOLD_SILENCE : s.silence >= this.longPauseFrames || (enough && s.silence >= this.silenceFrames)) {
          s.end = this.total;
          events.push({ type: 'end', seg: s, reason: 'pause' });
          this.seg = null;
        } else if (!hold && s.chunks.length >= this.maxFrames) {
          // Frase muy larga: se corta en el momento más bajo de los últimos ~1,5 s para no partir una palabra,
          // y lo que sigue empieza la frase siguiente.
          const from = Math.max(1, s.chunks.length - 50);
          let cut = s.chunks.length - 1;
          for (let k = from; k < s.chunks.length; k++) if (s.rms[k] < s.rms[cut]) cut = k;
          const restC = s.chunks.splice(cut + 1);
          const restR = s.rms.splice(cut + 1);
          s.length = s.chunks.length * FRAME;
          s.silence = 0;
          s.end = this.total - restC.length * FRAME;
          events.push({ type: 'end', seg: s, reason: 'max' });
          this.seg = this.newSeg(restC, restR);
          events.push({ type: 'start', seg: this.seg });
        }
      }
    }
    this.pending = data.slice(i);
    if (this.seg) events.push({ type: 'grow', seg: this.seg });
    return events;
  }

  // Fuerza el cierre de la frase en curso (al detener).
  flush() {
    if (!this.seg) return null;
    const s = this.seg; this.seg = null; s.end = this.total; return s;
  }

  static audioOf(seg, trimSilence = true) {
    let n = seg.chunks.length;
    // Se conservan hasta 600 ms después de la última voz detectada: la última palabra suele ser más suave
    // ("it", "urgente") y con ruido de fondo queda por debajo del umbral; cortarla hacía que se perdiera.
    if (trimSilence) n = Math.max(1, n - Math.max(0, seg.silence - 20));
    const out = new Float32Array(n * FRAME);
    for (let k = 0; k < n; k++) out.set(seg.chunks[k], k * FRAME);
    return out;
  }
}
