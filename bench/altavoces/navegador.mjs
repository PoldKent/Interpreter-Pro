// Prueba de la aplicación real (index.html en Chromium) con el sonido del equipo llegando de los altavoces de Windows
// a través del programa para Windows (js/native-audio.js), sin compartir la pantalla. Un sustituto del programa
// (window.chrome.webview) responde como la versión 0.5 en Windows 10 (sin Live Captions, con dos salidas de audio) y, al pedírselo la página,
// envía el audio de la prueba en trozos de 20 ms de PCM de 16 bits, al ritmo real, como SpeakerCapture.cs.
// Se compara con la misma prueba por un micrófono falso (navegador normal):
//   - el error de las frases definitivas (debe ser el mismo),
//   - el retraso con que cada palabra aparece en pantalla,
//   - errores de JavaScript,
// y se comprueba que mientras suena una grabación del Historial no entra audio, y el aviso de versión nueva.
//
// Uso: MODELS=<carpeta con los modelos Kroko> ORT=<onnxruntime-web/dist> node bench/altavoces/navegador.mjs [estandar|exigente]

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { REFERENCIA, REFERENCIA_EXIGENTE } from '../../js/bench-ref.js';
import { wer } from '../../js/bench-core.js';
import { serve } from '../lc-hybrid/servidor.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = process.env.MODELS, ORT = process.env.ORT;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT (ver el comentario del principio).'); process.exit(2); }
const which = process.argv[2] === 'exigente' ? 'exigente' : 'estandar';
const REF = which === 'exigente' ? REFERENCIA_EXIGENTE : REFERENCIA;

const server = await serve(ROOT, MODELS, ORT);

// Sustituto del programa para Windows 0.3 (Windows 10: sin Live Captions, con altavoces directos).
function hostMock({ wav }) {
  const listeners = [];
  const send = (data) => listeners.forEach((fn) => fn({ data }));
  window.__sent = [];
  let timer = 0;
  const b64 = (i16) => {
    const b = new Uint8Array(i16.buffer, i16.byteOffset, i16.byteLength);
    let s = '';
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  };
  async function start() {
    const buf = await (await fetch(wav)).arrayBuffer();
    const pcm = new Int16Array(buf, 44, (buf.byteLength - 44) >> 1);
    send({ type: 'sys-status', state: 'running', detail: 'Altavoces (simulados)' });
    const t0 = performance.now();
    window.__audioT0 = t0;
    let sent = 0;
    const CH = 320;
    // 2 s de silencio al final, como el silencio que el programa reproduce para mantener vivo el flujo.
    const total = pcm.length + 32000;
    timer = setInterval(() => {
      const due = Math.min(total, Math.floor(((performance.now() - t0) / 1000) * 16000));
      while (sent + CH <= due) {
        const chunk = sent + CH <= pcm.length ? pcm.slice(sent, sent + CH) : new Int16Array(CH);
        send({ type: 'sys-pcm', d: b64(chunk) });
        sent += CH;
      }
      if (sent + CH > total) clearInterval(timer);
    }, 20);
  }
  // Salidas de audio de Windows, como las envía el programa 0.5 (nombres de Windows).
  const OUTPUTS = [
    { id: '{0.0.0.00000000}.{a1}', name: 'Altavoces (Realtek(R) Audio)', def: true },
    { id: '{0.0.0.00000000}.{b2}', name: 'Auriculares (Logi USB Headset)', def: false },
  ];
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
    postMessage: (m) => {
      window.__sent.push(m.type);
      if (m.type === 'lc-hello') setTimeout(() => send({ type: 'lc-hello', version: '0.5.0', liveCaptions: false, loopback: true, floating: true, outputs: true }), 10);
      if (m.type === 'sys-list') setTimeout(() => send({ type: 'sys-devices', devices: OUTPUTS }), 10);
      if (m.type === 'sys-start') { window.__sysDevice = m.device; setTimeout(start, 30); }
      if (m.type === 'sys-stop') clearInterval(timer);
    },
  };
  window.__fakeHost = { send };
}

function plainGum() {
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => { const s = await gum(c); if (c && c.audio && window.__audioT0 == null) window.__audioT0 = performance.now(); return s; };
}

async function run(native) {
  const wav = path.join(ROOT, REF.archivo);
  const browser = await chromium.launch({
    args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`, '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript((src) => {
    localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: src, sysDeviceId: '', view: 'docked', settingsVersion: 8, historyMode: 'auto' }));
  }, native ? 'system' : 'mic');
  if (native) await page.addInitScript(hostMock, { wav: '/' + REF.archivo });
  else await page.addInitScript(plainGum);
  await page.goto('http://127.0.0.1:8123/?pruebas');
  await page.waitForFunction(() => window.crossOriginIsolated !== undefined);
  let ui = null;
  if (native) {
    // Ajustes: la fuente automática es «Altavoces de Windows».
    await page.waitForFunction(() => [...document.querySelectorAll('#sys-device option')].some((o) => o.value.startsWith('native:')), null, { timeout: 10000 });
    ui = await page.evaluate(() => ({
      summary: (document.getElementById('source-sum') || {}).textContent || '',
      box: ((document.getElementById('sys-box') || {}).textContent || '').slice(0, 140),
      options: [...document.querySelectorAll('#sys-device option')].map((o) => o.textContent),
    }));
    // Se elige una salida concreta (la segunda): el programa debe recibir su id al empezar.
    await page.evaluate(() => { const s = document.getElementById('sys-device'); s.value = 'native:{0.0.0.00000000}.{b2}'; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); });
    ui.chosen = await page.evaluate(() => document.getElementById('source-sum').textContent);
  }
  await page.locator('#workspace [data-action="start"], [data-action="start"]').first().click();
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
  await page.waitForFunction(() => window.__audioT0 != null, null, { timeout: 180000 });
  await page.waitForTimeout(REF.segundos * 1000 + 9000);
  const out = await page.evaluate(() => ({
    seen: window.__seen,
    lines: [...document.querySelectorAll('#ws-captions .cap-line:not(.cap-pending) .cap-text')].map((e) => e.textContent),
    pending: document.querySelectorAll('#ws-captions .cap-pending').length,
    sent: window.__sent || [],
  }));
  let extra = null;
  if (native) {
    // Grabación del Historial sonando: el audio que llega se descarta (silencio).
    extra = await page.evaluate(async () => {
      const hp = document.getElementById('hp-audio');
      const ctx = new AudioContext();
      const dst = ctx.createMediaStreamDestination();
      const osc = ctx.createOscillator(); osc.connect(dst); osc.start();
      hp.srcObject = dst.stream;
      await hp.play().catch(() => {});
      await new Promise((r) => setTimeout(r, 200));
      return { mutedWhilePlaying: document.querySelector('#hp-audio') && !hp.paused };
    });
    // Aviso de versión nueva del programa.
    await page.evaluate(() => window.__fakeHost.send({ type: 'upd', state: 'ready', version: '0.4.0', url: 'https://github.com/PoldKent/Interpreter-Pro/releases/latest' }));
    await page.waitForTimeout(300);
    extra.sysDevice = await page.evaluate(() => window.__sysDevice);
    extra.updBar = await page.evaluate(() => { const b = document.querySelector('.upd-bar'); return b && !b.hidden ? b.textContent : null; });
    await page.screenshot({ path: path.join('/tmp', `altavoces-${which}.png`) });
  }
  await browser.close();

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
  return { name: native ? 'Altavoces de Windows (programa simulado)' : 'Micrófono (navegador)', wer: w, p50: q(0.5), p90: q(0.9), matched: lats.length, total: ref.length, errors, pending: out.pending, lines: out.lines.length, ui, extra, sent: [...new Set(out.sent)] };
}

const results = [];
for (const native of [false, true]) results.push(await run(native));
server.close();
console.log(`\nPrueba ${which} (${REF.segundos} s) en la aplicación real:`);
for (const r of results) {
  const rate = typeof r.wer === 'number' ? r.wer : r.wer.rate;
  console.log(`- ${r.name}: error de las frases definitivas ${(100 * rate).toFixed(1).replace('.', ',')} % · palabra visible tras decirse: mediana ${r.p50} s, p90 ${r.p90} s (${r.matched}/${r.total} palabras) · ${r.lines} líneas, ${r.pending} pendientes al final · errores JS: ${r.errors.length}`);
  for (const e of r.errors.slice(0, 5)) console.log('    ' + e);
  if (r.ui) console.log('    Ajustes:', JSON.stringify(r.ui));
  if (r.extra) console.log('    Extra:', JSON.stringify(r.extra));
  if (r.sent.length) console.log('    Mensajes al programa:', r.sent.join(', '));
}
