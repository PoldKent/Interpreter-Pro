// Igualar el volumen del micrófono y del sonido del equipo antes de mezclarlos.
//
// Los modelos y el detector de frases oyen las dos fuentes sumadas. Si una llega mucho más baja que la otra (por
// ejemplo, el micrófono a través de un cable virtual, sin el control de volumen del navegador), esa voz pierde
// palabras, sobre todo al empezar cada turno: en una llamada real, con la voz de la persona 10 dB por debajo, su
// error pasa de 14,6 % a 27,1 %. Aquí se mide el volumen de voz de cada fuente y se sube la más baja; nunca se baja
// ninguna, y con el micrófono solo no se toca nada.
//
// Señal baja del equipo (v1.25.4): «Mezcla estéreo» de algunas tarjetas graba con el volumen de Windows ya aplicado. Con
// el volumen al mínimo la señal llega muy baja y el modelo de español falla mucho antes que el de inglés: la consulta
// médica 30 dB más baja daba 46,5 % de error en español (18,5 % en inglés). El sonido del equipo se sube solo, también
// cuando es la única fuente.
//
// Eco: si el micrófono también oye los altavoces, los modelos reciben la misma voz dos veces, la segunda con la
// acústica de la sala, y el error sube mucho (consulta médica: de 18 % a 29 %). Se reconoce porque el volumen del
// micrófono sigue al del equipo con un retraso fijo. Mientras habla el equipo, el micrófono se baja, salvo que suene
// claramente más de lo que explica el eco: entonces está hablando la persona. Con auriculares no hay eco y no actúa.
//
// La clase se copia tal cual en el AudioWorklet (js/audio.js usa Leveler.toString()): no puede usar nada de fuera.
export class Leveler {
  // sys: número de la fuente que es el sonido del equipo (-1: ninguna).
  constructor(sources, rate, sys = sources > 1 ? 1 : -1) {
    this.sys = sys;
    this.frame = Math.round(rate * 0.03); // se mide cada 30 ms
    this.n = 0; this.count = 0;
    this.maxGain = 5;       // +14 dB como máximo
    // El sonido del equipo puede llegar 100 veces más bajo y oírse bien (volumen de Windows al mínimo): hasta +46 dB. El
    // micrófono no: subiría voces lejanas.
    this.sysGain = 200;
    this.sysTarget = 0.09;
    this.minTarget = 0.05;  // volumen de voz al que se sube una fuente mientras la otra aún no ha hablado
    this.maxTarget = 0.12;  // y el máximo al que se sube, aunque la otra esté aún más alta
    this.step = 1 / (rate * 0.05); // el volumen cambia de forma gradual (~50 ms), sin chasquidos
    // Eco del equipo (fuente 1) en el micrófono (fuente 0): ver echo().
    this.logs = [[], []]; this.t = 0; this.ref = 0; this.echoOn = false; this.coupling = 0; this.hits = 0; this.misses = 0;
    this.duck = 1; this.duckNow = 1; this.over = 0;
    this.open = 1 / (rate * 0.01); this.close = 1 / (rate * 0.03);
    this.src = Array.from({ length: sources }, () => ({ sum: 0, hist: [], floor: 0.001, floors: [], quiet: 0.001, level: 0, heard: 0, gain: 1, now: 1 }));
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
        if (k === 0) { this.duckNow += (this.duck - this.duckNow) * (this.duck > this.duckNow ? this.open : this.close); y *= this.duckNow; }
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
    this.count++;
    for (const [k, s] of S.entries()) {
      s.rms = Math.sqrt(s.sum / this.frame); s.sum = 0;
      s.hist.push(s.rms); if (s.hist.length > 133) s.hist.shift(); // ruido de fondo: percentil 15 de los últimos ~4 s
      if (s.hist.length % 10 === 0 || s.hist.length === 133) s.floor = Math.max(1e-6, s.hist.slice().sort((a, b) => a - b)[Math.floor(s.hist.length * 0.15)]);
      // Quien habla 4 s sin pausas hace que ese percentil sea voz y no ruido: el ruido es el menor del último minuto.
      if (this.count % 33 === 0) { s.floors.push(s.floor); if (s.floors.length > 60) s.floors.shift(); }
      s.quiet = Math.min(s.floor, ...s.floors);
      s.voice = s.rms > Math.max(k === this.sys ? 0.0002 : 0.0015, s.floor * 3);
    }
    if (S.length < 2 && this.sys < 0) return;
    if (S.length > 1) this.echo(S[0], S[1]);
    S.forEach((s, k) => {
      if (!s.voice || (k === 0 && this.duck < 1)) return;
      // Si a la vez suena más la otra fuente, lo que entra por esta puede ser su eco: no se mide.
      if (S.some((o, j) => j !== k && o.voice && o.rms >= s.rms)) return;
      s.heard++;
      // Volumen de voz (en energía): aprende deprisa al principio y después despacio (~7 s de voz).
      const a = Math.max(0.004, 1 / s.heard);
      s.level = Math.sqrt(s.level * s.level * (1 - a) + s.rms * s.rms * a);
    });
    S.forEach((s, k) => {
      if (s.heard < 5) return; // al menos 150 ms de voz
      let other = 0;
      S.forEach((o, j) => { if (j !== k && o.heard >= 5) other = Math.max(other, o.level * o.gain); });
      const target = k === this.sys ? this.sysTarget : Math.min(this.maxTarget, Math.max(this.minTarget, other));
      let g = Math.min(k === this.sys ? this.sysGain : this.maxGain, Math.max(1, target / s.level));
      // El ruido de fondo no se sube por encima de lo que el detector de frases toma por silencio. Con el ruido de los
      // últimos 4 s (hasta la v1.28.0), al hablar sin pausas el volumen subía y bajaba unas 5 veces y el modelo de español
      // fallaba el doble (consulta médica con sonido bajo y micrófono abierto: 28 % de error; ahora, 17 %).
      if (s.quiet * g > 0.004) g = Math.max(1, 0.004 / s.quiet);
      s.gain = g;
    });
  }

  // Decide si el micrófono trae el eco del equipo y si en este momento se baja.
  echo(mic, sys) {
    const N = 133, [a, b] = this.logs; // últimos ~4 s, en escala logarítmica
    a.push(Math.log(Math.max(mic.rms, 3e-4))); b.push(Math.log(Math.max(sys.rms, 3e-4)));
    if (a.length > N) { a.shift(); b.shift(); }
    if (++this.t % 10 === 0 && a.length === N) this.follow(a, b);
    // Volumen del equipo que aún puede estar sonando en la sala (cae 60 dB en unos 0,9 s).
    this.ref = Math.max(sys.rms, this.ref * 0.8);
    const echo = this.echoOn && this.ref > 0.004 && mic.rms < 1.8 * this.coupling * this.ref;
    // Una sílaba suelta por encima no abre el micrófono; dos medidas seguidas (60 ms), sí.
    this.over = echo ? 0 : this.over + 1;
    this.duck = echo || (this.echoOn && this.ref > 0.004 && this.over < 2) ? 0.05 : 1;
  }

  // Busca el retraso con el que el volumen del micrófono se parece más al del equipo.
  follow(a, b) {
    const N = a.length, thr = Math.log(0.006);
    if (b.filter((x) => x > thr).length < N * 0.3) return; // el equipo casi no ha hablado: no se puede saber
    let best = -1, lag = 0;
    for (let d = -4; d <= 14; d++) {
      let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
      for (let i = Math.max(0, -d); i < N - Math.max(0, d); i++) { const x = a[i + d], y = b[i]; n++; sa += x; sb += y; aa += x * x; bb += y * y; ab += x * y; }
      const c = (n * ab - sa * sb) / Math.sqrt(Math.max(1e-9, (n * aa - sa * sa) * (n * bb - sb * sb)));
      if (c > best) { best = c; lag = d; }
    }
    if (best > 0.7) {
      this.hits++; this.misses = 0;
      const r = [];
      for (let i = Math.max(0, -lag); i < N - Math.max(0, lag); i++) if (b[i] > thr) r.push(a[i + lag] - b[i]);
      const m = Math.exp(r.sort((x, y) => x - y)[Math.floor(r.length * 0.4)]);
      this.coupling = this.echoOn ? this.coupling + (m - this.coupling) * 0.3 : m;
      if (this.hits >= 5) this.echoOn = true;
    } else {
      this.hits = 0;
      if (best < 0.4 && ++this.misses > 26) this.echoOn = false; // ~8 s sin parecerse: ya no hay eco (auriculares)
    }
  }
}
