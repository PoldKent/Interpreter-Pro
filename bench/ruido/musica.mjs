// Música de prueba sintética (instrumental: arpegio tipo piano, acordes, bajo y batería a 100 pulsaciones por minuto)
// y ruido rosa, en WAV mono de 16 bits a 16 kHz, para medir la reducción de ruido del sonido del equipo.
// No lleva canto: RNNoise trata el canto como voz, así que una canción cantada se quitaría mucho menos.
// Uso: node bench/ruido/musica.mjs <carpeta de salida> [segundos]
import fs from 'node:fs';
import path from 'node:path';

const SR = 16000;
const out = process.argv[2] || '.';
const secs = Number(process.argv[3] || 95);
const N = Math.floor(secs * SR);
function rng(s) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function music() {
  const r = rng(1), y = new Float32Array(N);
  const beat = 60 / 100, bar = beat * 4;
  const prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // La m, Fa, Do, Sol
  const f = (m) => 440 * 2 ** ((m - 69) / 12);
  const add = (s0, len, fn) => { for (let i = 0; i < len && s0 + i < N; i++) y[s0 + i] += fn(i / SR); };
  for (let t0 = 0, k = 0; t0 < secs; t0 += beat / 2, k++) {
    const chord = prog[Math.floor(t0 / bar) % 4];
    const s0 = Math.floor(t0 * SR);
    const note = chord[k % 3] + 12 * (k % 2);
    add(s0, Math.floor(beat * 1.5 * SR), (t) => { let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * f(note) * h * t) / (h * h); return 0.25 * Math.exp(-t * 3) * v; });
    if (k % 8 === 0) add(s0, Math.floor(bar * SR), (t) => {
      let v = 0;
      for (const m of chord) for (let h = 1; h <= 3; h++) v += Math.sin(2 * Math.PI * f(m) * h * t + h) / h;
      return 0.08 * Math.min(1, t * 4) * (v + 1.2 * Math.sin(2 * Math.PI * f(chord[0] - 24) * t));
    });
    const b = k / 2;
    if (k % 2 === 0 && b % 2 === 0) add(s0, 0.25 * SR, (t) => 0.9 * Math.exp(-t * 18) * Math.sin(2 * Math.PI * (50 + 100 * Math.exp(-t * 30)) * t));
    if (k % 2 === 0 && b % 2 === 1) add(s0, 0.2 * SR, (t) => 0.35 * Math.exp(-t * 20) * (r() * 2 - 1) + 0.2 * Math.exp(-t * 25) * Math.sin(2 * Math.PI * 190 * t));
    add(s0, 0.05 * SR, (t) => 0.08 * Math.exp(-t * 60) * (r() * 2 - 1));
  }
  return y;
}
function pink() {
  const r = rng(2), y = new Float32Array(N);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < N; i++) { const w = r() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; y[i] = b0 + b1 + b2 + w * 0.1848; }
  return y;
}
function wav(file, x) {
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  const g = 0.9 / peak, b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i] * g)) * 32767), 44 + i * 2);
  fs.writeFileSync(file, b);
}
fs.mkdirSync(out, { recursive: true });
wav(path.join(out, 'musica.wav'), music());
wav(path.join(out, 'ruido-rosa.wav'), pink());
console.log('Escritos musica.wav y ruido-rosa.wav en', out);
