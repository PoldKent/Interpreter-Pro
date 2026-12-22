// Igualar el volumen del micrófono y del sonido del equipo antes de mezclarlos.
//
// Los modelos y el detector de frases oyen las dos fuentes sumadas. Si una llega mucho más baja que la otra (por
// ejemplo, el micrófono a través de un cable virtual, sin el control de volumen del navegador), esa voz pierde
// palabras, sobre todo al empezar cada turno: en una llamada real, con la voz de la persona 10 dB por debajo, su
// error pasa de 14,6 % a 27,1 %. Aquí se mide el volumen de voz de cada fuente y se sube la más baja; nunca se baja
// ninguna, y con una sola fuente no se toca nada.
//
// La clase se copia tal cual en el AudioWorklet (js/audio.js usa Leveler.toString()): no puede usar nada de fuera.
export class Leveler {
  constructor(sources, rate) {
    this.frame = Math.round(rate * 0.03); // se mide cada 30 ms
    this.n = 0;
    this.maxGain = 5;       // +14 dB como máximo
    this.minTarget = 0.05;  // volumen de voz al que se sube una fuente mientras la otra aún no ha hablado
    this.maxTarget = 0.12;  // y el máximo al que se sube, aunque la otra esté aún más alta
    this.step = 1 / (rate * 0.05); // el volumen cambia de forma gradual (~50 ms), sin chasquidos
    this.src = Array.from({ length: sources }, () => ({ sum: 0, hist: [], floor: 0.001, level: 0, heard: 0, gain: 1, now: 1 }));
  }

  // chans: un Float32Array por fuente (null si no llega audio). Devuelve la suma, con cada fuente a su volumen.
  mix(chans, len, out) {
    for (let i = 0; i < len; i++) {
      let v = 0;
      for (let k = 0; k < this.src.length; k++) {
        const x = chans[k] ? chans[k][i] : 0, s = this.src[k];
        s.sum += x * x;
        s.now += (s.gain - s.now) * this.step;
        let y = x * s.now;
        // Un golpe de voz con el volumen subido se redondea en lugar de recortarse.
        if (s.now > 1.01 && (y > 0.7 || y < -0.7)) y = Math.sign(y) * (0.7 + 0.3 * Math.tanh((Math.abs(y) - 0.7) / 0.3));
        v += y;
      }
      out[i] = v;
      if (++this.n === this.frame) { this.n = 0; this.measure(); }
    }
    return out;
  }

  measure() {
    const S = this.src;
    for (const s of S) {
      s.rms = Math.sqrt(s.sum / this.frame); s.sum = 0;
      s.hist.push(s.rms); if (s.hist.length > 133) s.hist.shift(); // ruido de fondo: percentil 15 de los últimos ~4 s
      if (s.hist.length % 10 === 0 || s.hist.length === 133) s.floor = Math.max(1e-5, s.hist.slice().sort((a, b) => a - b)[Math.floor(s.hist.length * 0.15)]);
      s.voice = s.rms > Math.max(0.0015, s.floor * 3);
    }
    if (S.length < 2) return;
    S.forEach((s, k) => {
      if (!s.voice) return;
      // Si a la vez suena más la otra fuente, lo que entra por esta puede ser su eco: no se mide.
      if (S.some((o, j) => j !== k && o.rms >= s.rms)) return;
      s.heard++;
      // Volumen de voz (en energía): aprende deprisa al principio y después despacio (~7 s de voz).
      const a = Math.max(0.004, 1 / s.heard);
      s.level = Math.sqrt(s.level * s.level * (1 - a) + s.rms * s.rms * a);
    });
    S.forEach((s, k) => {
      if (s.heard < 5) return; // al menos 150 ms de voz
      let other = 0;
      S.forEach((o, j) => { if (j !== k && o.heard >= 5) other = Math.max(other, o.level); });
      const target = Math.min(this.maxTarget, Math.max(this.minTarget, other));
      let g = Math.min(this.maxGain, Math.max(1, target / s.level));
      // El ruido de fondo no se sube por encima de lo que el detector de frases toma por silencio.
      if (s.floor * g > 0.004) g = Math.max(1, 0.004 / s.floor);
      s.gain = g;
    });
  }
}
