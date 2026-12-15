// Prueba de la aplicación real (index.html en Chromium) en el modo de Windows 11, con Live Captions simuladas.
// El audio de la prueba de precisión entra por un micrófono falso; un sustituto del programa de Windows
// (window.chrome.webview) responde como él y envía el texto de dos Live Captions simuladas, con el mismo modelo que
// sim.mjs (0,45-1,1 s de retraso, ráfagas, correcciones, la instancia del otro idioma escribe el 80 % de las palabras, sin tildes). Se hace
// también sin el programa (navegador normal) y se comparan:
//   - el error de las frases definitivas (debe ser el mismo: siguen siendo de nuestro motor),
//   - el retraso con que cada palabra aparece en pantalla (texto en vivo o línea),
//   - errores de JavaScript.
//
// Uso: MODELS=<carpeta con los modelos Kroko> ORT=<onnxruntime-web/dist> node bench/lc-hybrid/navegador.mjs [estandar|exigente]
// Necesita Playwright (preinstalado en el entorno de pruebas) y los modelos de
// https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models (sherpa-onnx-streaming-zipformer-{en,es}-kroko-2025-08-06).

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { REFERENCIA, REFERENCIA_EXIGENTE } from '../../js/bench-ref.js';
import { wer } from '../../js/bench-core.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = process.env.MODELS, ORT = process.env.ORT;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT (ver el comentario del principio).'); process.exit(2); }
const which = process.argv[2] === 'exigente' ? 'exigente' : 'estandar';
const REF = which === 'exigente' ? REFERENCIA_EXIGENTE : REFERENCIA;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let file;
  if (url.pathname.startsWith('/__ort/')) file = path.join(ORT, url.pathname.slice(7));
  else if (url.pathname.startsWith('/__hf/')) file = path.join(MODELS, url.pathname.slice(6).replace('/resolve/main', ''));
  else file = path.join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  const ext = path.extname(file);
  const head = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'no-store' };
  if (ext === '.js' || ext === '.mjs') {
    const body = fs.readFileSync(file, 'utf8')
      .replaceAll('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/', 'http://127.0.0.1:8123/__ort/')
      .replace(/https:\/\/huggingface\.co\/csukuangfj\//g, 'http://127.0.0.1:8123/__hf/');
    res.writeHead(200, head); res.end(body); return;
  }
  head['Content-Length'] = fs.statSync(file).size;
  res.writeHead(200, head);
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(8123, '127.0.0.1', r));

// Sustituto del programa de Windows. Las Live Captions simuladas empiezan a escribir cuando el micrófono falso
// empieza a sonar (getUserMedia), con el mismo audio de referencia.
function hostMock({ segments, lat }) {
  let seed = 11;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return u - 3; };
  const fold = (w) => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const lc = { en: [], es: [] };
  for (const s of segments) {
    const ws = s.text.split(/\s+/).filter(Boolean);
    ws.forEach((w, i) => {
      const t = 1000 * (s.start + ((i + 0.5) / ws.length) * (s.end - s.start));
      for (const lang of ['en', 'es']) {
        if (s.lang !== lang && rnd() > 0.8) continue;
        lc[lang].push({ w: s.lang === lang ? w : fold(w), at: t + Math.min(1100, Math.max(450, lat + 130 * gauss())), typo: rnd() < 0.2 });
      }
    });
  }
  for (const l of ['en', 'es']) lc[l].sort((a, b) => a.at - b.at);
  const listeners = [];
  const send = (data) => listeners.forEach((fn) => fn({ data }));
  let audioT0 = null, started = false;
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => { const s = await gum(c); if (c && c.audio && audioT0 == null) { audioT0 = performance.now(); window.__audioT0 = audioT0; } return s; };
  const shown = { en: 0, es: 0 };
  setInterval(() => {
    if (!started || audioT0 == null) return;
    const now = performance.now() - audioT0;
    for (const lang of ['en', 'es']) {
      let n = shown[lang];
      while (n < lc[lang].length && lc[lang][n].at <= now) n++;
      if (n === shown[lang]) continue;
      shown[lang] = n;
      const words = lc[lang].slice(0, n).map((x, i) => (x.typo && i === n - 1 ? x.w + 'x' : x.w));
      send({ type: 'lc', lang, text: words.slice(-60).join(' ') });
    }
  }, 40);
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
    postMessage: (m) => {
      if (m.type === 'lc-hello') setTimeout(() => send({ type: 'lc-hello', version: 'simulado', liveCaptions: true }), 10);
      if (m.type === 'lc-start') { started = true; setTimeout(() => send({ type: 'lc-status', state: 'ready', detail: 'inglés y español (simulado)' }), 10); }
      if (m.type === 'lc-stop') started = false;
    },
  };
}

function plainGum() {
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => { const s = await gum(c); if (c && c.audio && window.__audioT0 == null) window.__audioT0 = performance.now(); return s; };
}

async function run(withLc) {
  const wav = path.join(ROOT, REF.archivo);
  const browser = await chromium.launch({
    args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`, '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: 'mic', view: 'docked', settingsVersion: 8, historyMode: 'auto' }));
  });
  if (withLc) await page.addInitScript(hostMock, { segments: REF.segments, lat: 700 });
  else await page.addInitScript(plainGum);
  await page.goto('http://127.0.0.1:8123/?pruebas');
  await page.waitForFunction(() => window.crossOriginIsolated === true);
  await page.locator('#workspace [data-action="start"], [data-action="start"]').first().click();
  // Registro de lo visible cada 50 ms: texto de las líneas y del texto en vivo de la ventana acoplada.
  await page.evaluate(() => {
    window.__seen = [];
    setInterval(() => {
      if (window.__audioT0 == null) return;
      const root = document.getElementById('ws-captions');
      const lines = [...root.querySelectorAll('.cap-line .cap-text')].map((e) => e.textContent).join(' ');
      const live = (root.querySelector('.cap-live') || {}).textContent || '';
      window.__seen.push({ t: performance.now() - window.__audioT0, text: lines + ' ' + live });
    }, 50);
  });
  await page.waitForFunction(() => window.__audioT0 != null, null, { timeout: 120000 });
  await page.waitForTimeout(REF.segundos * 1000 + 9000);
  const out = await page.evaluate(() => ({
    seen: window.__seen,
    lines: [...document.querySelectorAll('#ws-captions .cap-line:not(.cap-pending) .cap-text')].map((e) => e.textContent),
    pending: document.querySelectorAll('#ws-captions .cap-pending').length,
  }));
  await browser.close();

  // Retraso de cada palabra: primer momento en que en pantalla hay tantas apariciones de esa palabra como en la
  // referencia hasta ella (las palabras que el motor escribió mal no cuentan).
  const norm = (w) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]/g, '');
  const ref = [];
  for (const s of REF.segments) {
    const ws = s.text.split(/\s+/).map(norm).filter(Boolean);
    ws.forEach((w, i) => ref.push({ w, t: 1000 * (s.start + ((i + 0.5) / ws.length) * (s.end - s.start)) }));
  }
  const need = new Map();
  const lats = [];
  let k = 0;
  const counts = out.seen.map((s) => { const m = new Map(); for (const w of s.text.split(/\s+/).map(norm).filter(Boolean)) m.set(w, (m.get(w) || 0) + 1); return m; });
  for (const r of ref) {
    const n = (need.get(r.w) || 0) + 1; need.set(r.w, n);
    while (k < out.seen.length && out.seen[k].t < r.t) k++;
    for (let i = k; i < out.seen.length && out.seen[i].t < r.t + 6000; i++) {
      if ((counts[i].get(r.w) || 0) >= n) { lats.push(out.seen[i].t - r.t); break; }
    }
  }
  lats.sort((a, b) => a - b);
  const q = (p) => (lats.length ? (lats[Math.floor(p * (lats.length - 1))] / 1000).toFixed(2).replace('.', ',') : '—');
  const hyp = out.lines.join(' ');
  const refText = REF.segments.map((s) => s.text).join(' ');
  const w = wer(refText, hyp);
  return { name: withLc ? 'Con Live Captions (simuladas)' : 'Sin programa (navegador)', wer: w, p50: q(0.5), p90: q(0.9), matched: lats.length, total: ref.length, errors, pending: out.pending, lines: out.lines.length };
}

const results = [];
for (const withLc of [false, true]) results.push(await run(withLc));
server.close();
console.log(`\nPrueba ${which} (${REF.segundos} s) en la aplicación real:`);
for (const r of results) {
  const rate = typeof r.wer === 'number' ? r.wer : r.wer.rate;
  console.log(`- ${r.name}: error de las frases definitivas ${(100 * rate).toFixed(1).replace('.', ',')} % · palabra visible tras decirse: mediana ${r.p50} s, p90 ${r.p90} s (${r.matched}/${r.total} palabras) · ${r.lines} líneas, ${r.pending} pendientes al final · errores JS: ${r.errors.length}`);
  for (const e of r.errors.slice(0, 5)) console.log('    ' + e);
}
