// Igualar el volumen del micrófono y del sonido del equipo (js/level.js y el AudioWorklet de js/audio.js), en Chromium.
// Las dos fuentes son sintéticas: hablan por turnos (tono con pausas) y el micrófono llega 12 dB más bajo.
// Comprueba que la voz baja sube cerca de la otra, que la alta no cambia, que el eco del equipo en el micrófono no
// cuenta como voz y que con una sola fuente el audio pasa igual.
//
// Uso: node bench/volumen/navegador.mjs   (necesita Playwright; no usa modelos)
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Leveler } from '../../js/level.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'FALLO') + ' ' + msg); if (!ok) fails++; };
const dB = (x) => 20 * Math.log10(x);

// 1. La clase sola: 40 s, turnos de 4 s. mic y sys: amplitud de cada voz; eco: parte del equipo que oye el micrófono.
function simulate(mic, sys, eco = 0) {
  const lev = new Leveler(2, 16000), n = 128, out = new Float32Array(n), last = [0, 0];
  for (let i = 0; i < 40 * 16000; i += n) {
    const turn = Math.floor(i / 64000) % 2;
    const a = new Float32Array(n), b = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const t = (i + k) / 16000, v = t % 0.5 < 0.4 ? Math.sin(2 * Math.PI * 300 * t) : 0;
      b[k] = turn ? sys * v : 0;
      a[k] = (turn ? 0 : mic * v) + eco * b[k];
    }
    lev.mix([a, b], n, out);
    let e = 0; for (const x of out) e += x * x;
    if (i > 24 * 16000) last[turn] += e;
  }
  return { dif: dB(Math.sqrt(last[0] / last[1])), gains: lev.src.map((s) => s.gain) };
}
let r = simulate(0.04, 0.16);
check(Math.abs(r.dif) < 2.5 && r.gains[1] === 1, `micrófono 12 dB más bajo: queda a ${r.dif.toFixed(1)} dB; el equipo no cambia`);
r = simulate(0.04, 0.16, 0.05);
check(Math.abs(r.dif) < 2.5 && r.gains[1] === 1, `con eco del equipo en el micrófono: queda a ${r.dif.toFixed(1)} dB; el equipo no cambia`);
r = simulate(0.16, 0.04);
check(Math.abs(r.dif) < 2.5 && r.gains[0] === 1, `equipo 12 dB más bajo: queda a ${r.dif.toFixed(1)} dB; el micrófono no cambia`);
r = simulate(0.15, 0.16);
check(r.gains.every((g) => g < 1.15), `volúmenes parecidos: casi no se tocan (${r.gains.map((g) => g.toFixed(2)).join(' / ')})`);
r = simulate(0.001, 0.16);
check(r.gains[0] <= 5, 'un micrófono casi mudo no se sube más de 14 dB');

// 1b. Eco de los altavoces en el micrófono, con voces de audio/prueba-exigente.wav: el equipo y la persona hablan por
// turnos de 6 s. ruido: el micrófono nunca llega limpio.
{
  const b = fs.readFileSync(path.join(ROOT, 'audio/prueba-exigente.wav'));
  const v = Float32Array.from(new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + 44 + 120 * 32000)), (x) => x / 32768);
  const N = 480, D = 960; // tramos de 30 ms; retraso del eco: 60 ms
  const talk = (eco, both) => {
    const lev = new Leveler(2, 16000), out = new Float32Array(N), n = { eco: 0, ecoLow: 0, own: 0, ownLow: 0 };
    const turn = (i) => Math.floor(i / 96000) % 2;
    let r = 1;
    for (let i = D; i + N <= v.length / 2; i += N) {
      const sys = new Float32Array(N), mic = new Float32Array(N); let own = 0, rest = 0;
      for (let k = 0; k < N; k++) {
        const j = i + k; r = (r * 16807) % 2147483647;
        sys[k] = both || !turn(j) ? v[j] : 0;
        const o = both || turn(j) ? v[j + v.length / 2] * 0.7 : 0;
        const e = eco * (both || !turn(j - D) ? v[j - D] : 0);
        mic[k] = o + e + (r / 2147483647 - 0.5) * 0.002; own += o * o; rest += e * e;
      }
      lev.mix([mic, sys], N, out);
      if (i < 16000 * 30) continue; // tarda unos segundos de voz en reconocer el eco
      if (Math.sqrt(own / N) > 0.02) { n.own++; if (lev.duck < 1) n.ownLow++; } else if (Math.sqrt(rest / N) > 0.01) { n.eco++; if (lev.duck < 1) n.ecoLow++; }
    }
    return { on: lev.echoOn, eco: n.ecoLow / Math.max(1, n.eco), own: n.ownLow / Math.max(1, n.own) };
  };
  r = talk(0.5, false);
  check(r.on && r.eco > 0.8 && r.own < 0.05, `con altavoces: se quita el ${(100 * r.eco).toFixed(0)} % del eco y se baja el ${(100 * r.own).toFixed(1)} % de la voz de la persona`);
  r = talk(0, false);
  check(!r.on && r.own === 0, 'con auriculares no se toca el micrófono');
  r = talk(0, true);
  check(!r.on && r.own === 0, 'con auriculares y los dos hablando a la vez, tampoco');
}

// 1c. Sonido del equipo muy bajo (volumen de Windows al mínimo): se sube solo, con micrófono en silencio o sin él.
for (const n of [1, 2]) {
  const lev = new Leveler(n, 16000, n - 1), out = new Float32Array(480); let e = 0, c = 0;
  for (let i = 0; i < 20 * 16000; i += 480) {
    const v = new Float32Array(480);
    for (let k = 0; k < 480; k++) { const t = (i + k) / 16000; v[k] = t % 0.5 < 0.4 ? 0.0028 * Math.sin(2 * Math.PI * 300 * t) : 0; }
    lev.mix(n === 1 ? [v] : [new Float32Array(480), v], 480, out);
    if (i > 5 * 16000 && lev.src[n - 1].voice) { e += out.reduce((a, x) => a + x * x, 0) / 480; c++; }
  }
  const rms = Math.sqrt(e / c);
  check(rms > 0.06 && rms < 0.13, `sonido del equipo 36 dB más bajo, ${n} fuente(s): queda a ${rms.toFixed(3)}`);
}
{
  const lev = new Leveler(1, 16000), v = new Float32Array(480).fill(0.002), out = new Float32Array(480);
  for (let i = 0; i < 300; i++) lev.mix([v], 480, out);
  check(out[0] === v[0], 'con el micrófono solo no se toca nada');
}

// 1d. Conversación sin pausas con el equipo 36 dB más bajo: el volumen que se le da no sube y baja mientras se habla.
{
  const b = fs.readFileSync(path.join(ROOT, 'audio/prueba-exigente.wav')), N = 480;
  const v = Float32Array.from(new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + 44 + 180 * 32000)), (x) => x / 32768 / 63);
  const lev = new Leveler(2, 16000), out = new Float32Array(N), g = [];
  for (let i = 0; i + N <= v.length; i += N) { lev.mix([new Float32Array(N), v.subarray(i, i + N)], N, out); if (i > 10 * 16000) g.push(lev.src[1].gain); }
  g.sort((x, y) => x - y);
  const swing = g[Math.floor(g.length * 0.95)] / g[Math.floor(g.length * 0.05)];
  check(swing < 2.5, `hablando sin pausas, el volumen del equipo varía ${swing.toFixed(1)} veces`);
}

// 2. La captura real (AudioCapture con su AudioWorklet).
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((q, res) => {
  const u = new URL(q.url, 'http://x').pathname, f = path.join(ROOT, path.normalize(u));
  if (u === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><title>prueba</title>'); return; }
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.statusCode = 404; res.end(); return; }
  res.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream');
  res.end(fs.readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch({ args: ['--no-proxy-server', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
const cap = await page.evaluate(async () => {
  const { AudioCapture } = await import('/js/audio.js');
  const gen = new AudioContext();
  await gen.resume();
  // Fuente sintética: tono de 300 Hz que habla en los turnos pares (0) o impares (1), de 1,5 s.
  const source = (amp, turn) => {
    const len = gen.sampleRate * 3, buf = gen.createBuffer(1, len, gen.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) { const t = i / gen.sampleRate; if (Math.floor(t / 1.5) === turn && t % 0.5 < 0.4) d[i] = amp * Math.sin(2 * Math.PI * 300 * t); }
    const s = gen.createBufferSource(), dest = gen.createMediaStreamDestination();
    s.buffer = buf; s.loop = true; s.connect(dest); return { s, stream: dest.stream };
  };
  const run = async (which, micAmp) => {
    const mic = source(micAmp, 0), sys = source(0.16, 1), at = gen.currentTime + 0.2;
    mic.s.start(at); sys.s.start(at);
    navigator.mediaDevices.getUserMedia = async (c) => (c.audio.deviceId && c.audio.deviceId.exact === 'sys' ? sys.stream : mic.stream);
    const got = [];
    const cap = new AudioCapture((x) => got.push(x));
    await cap.start(which, 'mic', which === 'both' ? 'sys' : '', {});
    await new Promise((ok) => setTimeout(ok, 9500));
    cap.stop();
    // Volumen de los trozos de 100 ms con voz de los últimos 6 s (dos ciclos de turnos).
    return got.slice(-60).map((x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length)).filter((v) => v > 0.012).sort((a, b) => a - b);
  };
  return { both: await run('both', 0.04), solo: await run('mic', 0.04) };
});
const med = (a) => a[Math.floor(a.length / 2)] || 0;
const low = cap.both.slice(0, cap.both.length >> 1), high = cap.both.slice(cap.both.length >> 1);
check(cap.both.length > 25 && dB(med(high) / med(low)) < 4, `captura de las dos fuentes: ${dB(med(high) / med(low)).toFixed(1)} dB entre las dos voces (eran 12)`);
check(Math.abs(dB(med(cap.solo) / (0.04 / Math.SQRT2))) < 1, `con una sola fuente el volumen no cambia (${med(cap.solo).toFixed(3)})`);
check(!errors.length, `sin errores de JavaScript${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close();
server.close();
console.log(fails ? `${fails} fallos` : 'Todo correcto');
process.exit(fails ? 1 : 0);
