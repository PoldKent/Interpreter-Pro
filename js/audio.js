// Captura de audio (micrófono, sistema o pestaña) a 16 kHz y corte en frases con un detector de voz por energía.

const SR = 16000;
const FRAME = 480; // 30 ms

const WORKLET_SRC = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1600); this.n = 0; }
  process(inputs) {
    const ch = inputs[0];
    if (ch && ch.length) {
      const a = ch[0];
      for (let i = 0; i < a.length; i++) {
        let v = a[i];
        for (let c = 1; c < ch.length; c++) v += ch[c][i];
        this.buf[this.n++] = v / ch.length;
        if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor('tap', Tap);
`;

export class AudioCapture {
  constructor(onSamples) {
    this.onSamples = onSamples;
    this.streams = [];
    this.ctx = null;
    this.meters = {}; // { mic: AnalyserNode, system: AnalyserNode }
    this._buf = new Float32Array(512);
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

  async start(source, micDeviceId = '') {
    const streams = [];
    if (source === 'mic' || source === 'both') {
      streams.push({ kind: 'mic', stream: await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1,
          ...(micDeviceId ? { deviceId: { exact: micDeviceId } } : {}),
        },
      }) });
    }
    if (source === 'system' || source === 'both') {
      if (!navigator.mediaDevices.getDisplayMedia) {
        throw new Error('Este navegador no permite capturar el audio del sistema. Usa el micrófono.');
      }
      const s = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        systemAudio: 'include',
      });
      if (!s.getAudioTracks().length) {
        s.getTracks().forEach((t) => t.stop());
        throw new Error('No se compartió audio. Al elegir la pantalla o la pestaña, activa "Compartir audio".');
      }
      streams.push({ kind: 'system', stream: s });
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
  }

  async build(streams, rate) {
    this.ctx = rate ? new AudioContext({ sampleRate: rate }) : new AudioContext();
    const ratio = this.ctx.sampleRate / SR;
    const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
    await this.ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const tap = new AudioWorkletNode(this.ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 0 });
    tap.port.onmessage = (e) => this.onSamples(ratio === 1 ? e.data : downsample(e.data, ratio));
    this.meters = {};
    for (const { kind, stream: s } of streams) {
      const audioOnly = new MediaStream(s.getAudioTracks());
      const src = this.ctx.createMediaStreamSource(audioOnly);
      src.connect(tap);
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

  stop() {
    this.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    this.streams = [];
    if (this.ctx) { this.ctx.close(); this.ctx = null; }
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

// Corta el audio en frases: empieza al detectar voz y termina tras una pausa o al llegar al máximo de duración.
export class Segmenter {
  constructor(opts) {
    this.set(opts);
    this.noise = 0.004;
    this.pending = new Float32Array(0);
    this.pre = []; // ~300 ms antes de la voz
    this.seg = null; // { id, chunks:[], length, silence, voiced }
    this.nextId = 1;
    this.level = 0;
  }

  set({ silenceMs = 700, maxSeconds = 12, sensitivity = 5 } = {}) {
    this.silenceFrames = Math.round(silenceMs / 30);
    this.maxSamples = maxSeconds * SR;
    // Sensibilidad 1..10: más alta = detecta voz más baja.
    this.ratio = 6 - sensitivity * 0.45; // 1..10 -> 5.55..1.5
    this.minAbs = 0.012 - sensitivity * 0.001; // 0.011..0.002
  }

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
      let sum = 0;
      for (let k = 0; k < f.length; k++) sum += f[k] * f[k];
      const rms = Math.sqrt(sum / f.length);
      this.level = rms;
      const thr = Math.max(this.noise * this.ratio, this.minAbs);
      const voiced = rms > thr;
      const copy = f.slice(0);

      if (!this.seg) {
        // Seguimiento lento del ruido de fondo cuando no hay voz.
        this.noise = this.noise * 0.98 + Math.min(rms, this.noise * 3) * 0.02;
        this.pre.push(copy);
        if (this.pre.length > 10) this.pre.shift();
        if (voiced) {
          this.seg = { id: this.nextId++, chunks: this.pre.slice(), length: this.pre.length * FRAME, silence: 0, voiced: 1, peak: rms };
          this.pre = [];
          events.push({ type: 'start', seg: this.seg });
        }
      } else {
        const s = this.seg;
        s.chunks.push(copy);
        s.length += FRAME;
        if (voiced) { s.silence = 0; s.voiced++; s.peak = Math.max(s.peak, rms); } else s.silence++;
        if (s.silence >= this.silenceFrames || s.length >= this.maxSamples) {
          events.push({ type: 'end', seg: s, reason: s.silence >= this.silenceFrames ? 'pause' : 'max' });
          this.seg = null;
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
    const s = this.seg; this.seg = null; return s;
  }

  static audioOf(seg, trimSilence = true) {
    let n = seg.chunks.length;
    if (trimSilence) n = Math.max(1, n - Math.max(0, seg.silence - 5));
    const out = new Float32Array(n * FRAME);
    for (let k = 0; k < n; k++) out.set(seg.chunks[k], k * FRAME);
    return out;
  }
}
