// Altavoces de Windows sin compartir la pantalla, a través del programa Interpreter Pro para Windows
// (windows/InterpreterPro/SpeakerCapture.cs). El programa abre la salida predeterminada de Windows en modo
// «loopback» (como Vibe y Live Captions) y envía a la página audio mono de 16 kHz en trozos de 20 ms. Aquí se
// convierte en una pista de audio normal, así que para el resto de la aplicación es igual que compartir la
// pantalla: medidores, motor, historial y grabación funcionan sin cambios.
//
// Mensajes: página → programa { type: 'sys-start', device } · { type: 'sys-stop' } · { type: 'sys-list' }
//           programa → página { type: 'sys-pcm', d: base64 de PCM de 16 bits } · { type: 'sys-status', state, detail }
//                             { type: 'sys-devices', devices: [{ id, name, def }] } (programa 0.5 o posterior)
//
// Valores del ajuste sysDeviceId: NATIVE = la salida predeterminada de Windows (sigue a Windows si cambia);
// NATIVE + ':' + id = una salida concreta, con su nombre de Windows (por ejemplo, «Altavoces (Realtek(R) Audio)»).

export const NATIVE = 'native';
export const isNative = (id) => typeof id === 'string' && (id === NATIVE || id.startsWith(NATIVE + ':'));
export const nativeId = (endpoint) => `${NATIVE}:${endpoint}`;

const RATE = 16000;
// Reproductor interno: cola de trozos con 60 ms de margen al empezar y como mucho 300 ms de retraso. Si un trozo
// llega tarde, sale silencio en su lugar.
const WORKLET_SRC = `
class NativeSrc extends AudioWorkletProcessor {
  constructor() {
    super();
    this.q = []; this.off = 0; this.avail = 0; this.started = false;
    this.port.onmessage = (e) => {
      const f = e.data;
      this.q.push(f); this.avail += f.length;
      while (this.avail > ${RATE * 0.3} && this.q.length > 1) {
        const d = this.q.shift(); this.avail -= d.length - this.off; this.off = 0;
      }
    };
  }
  process(inputs, outputs) {
    const out = outputs[0] && outputs[0][0];
    if (!out) return true;
    if (!this.started) {
      if (this.avail < ${RATE * 0.06}) { out.fill(0); return true; }
      this.started = true;
    }
    let i = 0;
    while (i < out.length && this.q.length) {
      const f = this.q[0];
      const n = Math.min(out.length - i, f.length - this.off);
      out.set(f.subarray(this.off, this.off + n), i);
      i += n; this.off += n; this.avail -= n;
      if (this.off >= f.length) { this.q.shift(); this.off = 0; }
    }
    if (i < out.length) { out.fill(0, i); this.started = false; }
    return true;
  }
}
registerProcessor('native-src', NativeSrc);
`;

export class NativeAudio {
  constructor(bridge) {
    this.bridge = bridge;
    this.ctx = null;
    this.node = null;
    this.label = '';
    this.muted = false;      // mientras suena una grabación del Historial, para no transcribirla
    this.onError = null;     // (detalle) la salida de audio dejó de estar disponible a mitad de la sesión
    this.onRecovered = null; // (nombre) el programa (0.7 o posterior) volvió a conectarla solo
    this.waiter = null;
    this.gen = 0;            // sube con cada apertura y cierre: una apertura que quedó atrás se abandona sola
    this.outputs = null;     // salidas de audio de Windows, cuando el programa las envía
    this.onOutputs = null;   // la lista cambió (se conectaron o desconectaron auriculares, otra predeterminada…)
    bridge.onPcm = (d) => this.push(d);
    bridge.onSys = (state, detail) => this.status(state, detail);
    bridge.onOutputs = (list) => {
      this.outputs = (Array.isArray(list) ? list : [])
        .filter((d) => d && typeof d.id === 'string' && d.id)
        .map((d) => ({ id: nativeId(d.id), name: String(d.name || 'Salida de audio'), def: !!d.def }));
      if (this.onOutputs) this.onOutputs(this.outputs);
    };
  }

  get available() { return !!(this.bridge.info && this.bridge.info.loopback); }
  // Programa 0.5 o posterior: sabe enumerar las salidas de audio.
  get canList() { return !!(this.bridge.info && this.bridge.info.outputs); }
  list() { if (this.canList) this.bridge.send({ type: 'sys-list' }); }
  // La salida predeterminada de Windows, si se conoce.
  get defaultOutput() { return (this.outputs || []).find((d) => d.def) || null; }

  // id: NATIVE (la predeterminada) o NATIVE + ':' + id de una salida concreta.
  async open(id = NATIVE) {
    this.close();
    const gen = ++this.gen;
    const ctx = new AudioContext({ sampleRate: RATE });
    this.ctx = ctx;
    // Si se cerró (u otra apertura empezó) mientras se preparaba el audio, esta apertura se abandona.
    const stale = () => {
      if (gen === this.gen) return false;
      if (this.ctx !== ctx) ctx.close().catch(() => {});
      return true;
    };
    const abort = () => Object.assign(new Error('Se cerró la captura de los altavoces de Windows.'), { name: 'AbortError' });
    const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
    try { await ctx.audioWorklet.addModule(url); } catch (e) {
      if (!stale() && this.ctx === ctx) { this.ctx = null; ctx.close().catch(() => {}); }
      throw e;
    } finally { URL.revokeObjectURL(url); }
    if (stale()) throw abort();
    const node = new AudioWorkletNode(ctx, 'native-src', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
    const dest = ctx.createMediaStreamDestination();
    dest.channelCount = 1;
    node.connect(dest);
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    if (stale()) throw abort();
    this.node = node;
    const ready = new Promise((resolve, reject) => {
      const w = { resolve, reject, timer: 0 };
      w.timer = setTimeout(() => {
        if (this.waiter === w) this.waiter = null;
        reject(new Error('El programa no respondió al abrir los altavoces de Windows.'));
      }, 8000);
      this.waiter = w;
    });
    const device = typeof id === 'string' && id.startsWith(NATIVE + ':') ? id.slice(NATIVE.length + 1) : '';
    this.bridge.send({ type: 'sys-start', device });
    try {
      this.label = await ready;
    } catch (e) {
      if (gen === this.gen) this.close();
      throw e;
    }
    return dest.stream;
  }

  status(state, detail) {
    const w = this.waiter;
    if (w && state === 'running') { clearTimeout(w.timer); this.waiter = null; w.resolve(detail || 'altavoces de Windows'); return; }
    if (w && state === 'error') {
      clearTimeout(w.timer); this.waiter = null;
      w.reject(new Error(`No se pudo escuchar los altavoces de Windows${detail ? ` (${detail})` : ''}. Compruebe que hay una salida de audio activa o elija otra fuente en Ajustes.`));
      return;
    }
    if (state === 'error' && this.node && this.onError) this.onError(detail || '');
    if (state === 'recovered' && this.node) { this.label = detail || this.label; if (this.onRecovered) this.onRecovered(detail || ''); }
  }

  push(b64) {
    if (!this.node || typeof b64 !== 'string') return;
    const bin = atob(b64);
    const n = bin.length >> 1;
    const f = new Float32Array(n);
    if (!this.muted) {
      for (let i = 0; i < n; i++) {
        let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
        if (v >= 32768) v -= 65536;
        f[i] = v / 32768;
      }
    }
    this.node.port.postMessage(f, [f.buffer]);
  }

  close() {
    this.gen++;
    const w = this.waiter;
    if (w) {
      // La apertura que esperaba al programa termina con error en vez de quedarse esperando.
      clearTimeout(w.timer); this.waiter = null;
      w.reject(Object.assign(new Error('Se cerró la captura de los altavoces de Windows.'), { name: 'AbortError' }));
    }
    if (!this.ctx) return;
    this.bridge.send({ type: 'sys-stop' });
    try { this.node.disconnect(); } catch (e) { /* */ }
    this.ctx.close().catch(() => {});
    this.ctx = null;
    this.node = null;
  }
}

// Convierte PCM de 16 bits a base64, como lo envía el programa (para las pruebas con audio simulado).
export function pcmToBase64(int16) {
  const b = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
}
