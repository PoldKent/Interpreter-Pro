// Velocidad real del texto en vivo de Kroko, como en el navegador: el audio llega en tiempo real (bloques de 0,1 s),
// cada modelo (inglés y español) trabaja en su propio hilo con ONNX Runtime Web en WebAssembly (1 hilo, igual que
// js/kroko-worker.js) y la página junta las piezas con DualStream y el mismo detector de frases.
// Mide, con el reloj de pared:
//   - texto en vivo: cuánto tarda cada pieza en aparecer desde el momento del audio en que se dijo;
//   - frase definitiva: cuánto tarda desde el final de la frase.
// Para emular una CPU más lenta, ejecútelo dentro de un grupo de control con cuota de CPU (ver README).
// Uso: KROKO=/ruta/modelos ORT_PATH=/ruta/node_modules node realtime.mjs llamada.wav [inicio_s] [duración_s] [salida.json]
// GATE=on: pausa de los modelos en silencios largos (js/silence-gate.js), en el mismo orden que la aplicación.
// Mide además la CPU de todo el proceso (los dos modelos incluidos) cada segundo; si existe <llamada>.ref.json
// (casos de gate-cases.py), la separa en segundos con voz y segundos de silencio.
import fs from 'fs';
import path from 'path';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ortWeb = () => import(path.join(process.env.ORT_PATH, 'onnxruntime-web/dist/ort.node.min.mjs'));

if (!isMainThread) {
  // ---------- Hilo de un modelo (equivale a js/kroko-worker.js) ----------
  const ort = await ortWeb();
  ort.env.wasm.numThreads = 1;
  const { createKroko, KrokoStream } = await import(path.join(ROOT, 'js/kroko.js'));
  const { KROKO_MODELS } = await import(path.join(ROOT, 'js/kroko-models.js'));
  const lang = workerData.lang; const cfg = KROKO_MODELS[lang];
  const d = path.join(process.env.KROKO, cfg.dir);
  const rd = (f) => new Uint8Array(fs.readFileSync(path.join(d, f)));
  const model = await createKroko(ort, { encoder: rd('encoder.onnx'), decoder: rd('decoder.onnx'), joiner: rd('joiner.onnx'), tokens: fs.readFileSync(path.join(d, 'tokens.txt'), 'utf8') }, { meta: cfg.meta });
  let stream = new KrokoStream(model); stream.accept(new Float32Array(24000)); await stream.decode(); stream = new KrokoStream(model);
  let busy = false;
  const pump = async () => {
    if (busy) return; busy = true;
    while (stream.ready()) { const s = stream; const t0 = performance.now(); const toks = await s.decode(); if (s !== stream) continue; parentPort.postMessage({ lang, toks, until: s.until, ms: performance.now() - t0 }); }
    busy = false;
  };
  parentPort.on('message', (m) => {
    if (m.reset) { stream = new KrokoStream(model); parentPort.postMessage({ lang, reset: true }); return; }
    if (m.samples) { stream.accept(m.samples); pump(); }
  });
  parentPort.postMessage({ ready: true });
} else {
  // ---------- Página ----------
  const { Segmenter } = await import(path.join(ROOT, 'js/audio.js'));
  const { DualStream } = await import(path.join(ROOT, 'js/kroko.js'));
  const { SilenceGate } = await import(path.join(ROOT, 'js/silence-gate.js'));
  const SEGMENTATION = { sensitivity: 6, silenceMs: 400, minSeconds: 1.5, longPauseMs: 900, maxSeconds: 6 };
  const MIN_VOICED = 15;
  const [, , wav, from = '0', dur = '180', out = ''] = process.argv;
  const buf = fs.readFileSync(wav); const pcm = new Int16Array(buf.buffer, buf.byteOffset + 44, (buf.length - 44) >> 1);
  const s0 = Math.round(Number(from) * 16000); const s1 = Math.min(pcm.length, s0 + Math.round(Number(dur) * 16000));
  const audio = Float32Array.from(pcm.subarray(s0, s1), (x) => x / 32768);
  const workers = {};
  await Promise.all(['en', 'es'].map((lang) => new Promise((res) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { lang } }); workers[lang] = w; w.once('message', res); })));
  const seg = new Segmenter(SEGMENTATION); let dual = new DualStream(); const synced = { en: true, es: true };
  const live = []; const fin = []; const ms = { en: 0, es: 0 }; const lag = { en: [], es: [] };
  let T0 = 0; let sent = 0; let done = false;
  const gate = new SilenceGate({ enabled: process.env.GATE === 'on' });
  let base = 0, fed = 0; // base: muestras no enviadas por la pausa; fed: enviadas
  const refFile = wav.replace(/\.wav$/, '.ref.json');
  const ref = fs.existsSync(refFile) ? JSON.parse(fs.readFileSync(refFile, 'utf8')) : null;
  const cpu = { voz: [0, 0], silencio: [0, 0], todo: [0, 0] }; let lastCpu = process.cpuUsage(); let lastSec = 0;
  const now = () => (performance.now() - T0) / 1000; // segundos de pared desde que empezó el audio
  for (const [lang, w] of Object.entries(workers)) {
    w.on('message', (m) => {
      if (m.reset) { synced[lang] = true; return; }
      if (!m.toks || !synced[lang]) return;
      const t = now(); ms[lang] += m.ms; lag[lang].push(Math.max(0, fed / 16000 - m.until));
      dual.add(lang, m.toks, m.until);
      // Tiempos de los modelos -> tiempo real (al reanudar no queda ninguna frase pendiente de antes de la pausa).
      for (const x of m.toks) live.push(t - (x.t + base / 16000));
      for (const p of dual.ready()) fin.push(t - (p.end + base / 16000));
    });
  }
  T0 = performance.now();
  await new Promise((resolve) => {
    const tick = () => {
      const target = Math.min(audio.length + 32000, Math.floor(now() * 16000));
      while (sent + 1600 <= target) {
        const chunk = sent < audio.length ? audio.slice(sent, sent + 1600) : new Float32Array(1600);
        const send = (b) => { fed += b.length; for (const w of Object.values(workers)) w.postMessage({ samples: b }); };
        const b = gate.take(chunk); if (b) send(b);
        for (const ev of seg.push(chunk)) if (ev.type === 'end' && ev.seg.voiced >= MIN_VOICED) dual.endPhrase(ev.seg.id, Math.max(0, (ev.seg.end - base) / 16000));
        const r = gate.update(chunk, { open: !!seg.seg, busy: dual.pending.length > 0, thr: seg.thr() });
        if (r) {
          if (r.reset) {
            const prev = dual.prev; base += fed + r.skipped; fed = 0; dual = new DualStream(); dual.prev = prev; synced.en = synced.es = false;
            for (const w of Object.values(workers)) w.postMessage({ reset: true });
          } else base += r.skipped;
          for (const x of r.blocks) send(x);
        }
        sent += 1600;
      }
      // CPU de cada segundo de audio, separada en voz y silencio.
      const sec = Math.floor(sent / 16000);
      if (sec > lastSec) {
        const c = process.cpuUsage(lastCpu); lastCpu = process.cpuUsage();
        const used = (c.user + c.system) / 1e6, span = sec - lastSec, at = lastSec; lastSec = sec;
        const voz = !ref || ref.some((x) => at + span > x.start - 0.5 && at < x.end + 2);
        for (const k of [voz ? 'voz' : 'silencio', 'todo']) { cpu[k][0] += used; cpu[k][1] += span; }
      }
      if (sent >= audio.length + 32000) { setTimeout(resolve, 4000); return; }
      setTimeout(tick, 20);
    };
    tick();
  });
  const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };
  const secs = audio.length / 16000;
  const res = { file: path.basename(wav), from: Number(from), seconds: secs, live: [pct(live, 0.5), pct(live, 0.9)], final: [pct(fin, 0.5), pct(fin, 0.9)], phrases: fin.length,
    rtf: { en: +(ms.en / 1000 / secs).toFixed(3), es: +(ms.es / 1000 / secs).toFixed(3) }, maxLag: { en: pct(lag.en, 1), es: pct(lag.es, 1) },
    gate: process.env.GATE === 'on', saved: +(gate.stats.skipped / Math.max(1, gate.stats.seen)).toFixed(3),
    // Núcleos ocupados de media (1 = un núcleo entero) en los segundos con voz, con silencio y en total.
    cpu: Object.fromEntries(Object.entries(cpu).map(([k, [u, n]]) => [k, n ? +(u / n).toFixed(3) : null])) };
  console.log(JSON.stringify(res));
  if (out) fs.writeFileSync(out, JSON.stringify(res, null, 1));
  for (const w of Object.values(workers)) w.terminate();
}
