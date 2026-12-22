// Prueba de la página prueba.html dentro del programa de Windows 11, con Live Captions simuladas: comprueba que la
// prueba con un audio propio (y su texto correcto pegado) mide a la vez Live Captions y nuestro motor y que el
// informe trae las dos precisiones y los dos retrasos.
// Las Live Captions simuladas escriben cada palabra 0,45-1,1 s después de que suene (mediana 0,7 s), cuentan desde
// que empieza a sonar el audio, se equivocan en un 5 % de las palabras de su idioma y escriben un 10 % de las del
// otro (que cuentan como palabras de más). El informe debería dar para Live Captions un retraso de ~0,7 s y un error
// de ~5 % + la parte del otro idioma.
//
// Uso: MODELS=… ORT=… node bench/lc-hybrid/prueba-lc.mjs [estandar|exigente]

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { REFERENCIA, REFERENCIA_EXIGENTE } from '../../js/bench-ref.js';
import { serve } from './servidor.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = process.env.MODELS, ORT = process.env.ORT;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT.'); process.exit(2); }
const REF = process.argv[2] === 'exigente' ? REFERENCIA_EXIGENTE : REFERENCIA;
const server = await serve(ROOT, MODELS, ORT);

function hostMock({ segments, lat }) {
  let seed = 5;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return u - 3; };
  const fold = (w) => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const lc = { en: [], es: [] };
  for (const s of segments) {
    const ws = s.text.split(/\s+/).filter(Boolean);
    ws.forEach((w, i) => {
      const t = 1000 * (s.start + ((i + 0.5) / ws.length) * (s.end - s.start));
      for (const lang of ['en', 'es']) {
        if (s.lang !== lang && rnd() > 0.1) continue;
        const word = s.lang === lang ? (rnd() < 0.05 ? 'zzz' : w) : fold(w);
        lc[lang].push({ w: word, at: t + Math.min(1100, Math.max(450, lat + 130 * gauss())) });
      }
    });
  }
  // Live Captions no desordena las palabras: cada una aparece como pronto con la anterior.
  for (const l of ['en', 'es']) for (let i = 1; i < lc[l].length; i++) lc[l][i].at = Math.max(lc[l][i].at, lc[l][i - 1].at);
  const listeners = [];
  const send = (data) => listeners.forEach((fn) => fn({ data }));
  // Momento en que empieza a sonar el audio de la prueba.
  let t0 = null, on = false;
  const orig = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
    if (this.buffer && this.buffer.duration > 5) t0 = performance.now() + Math.max(0, when - this.context.currentTime) * 1000;
    return orig.call(this, when, ...rest);
  };
  const shown = { en: 0, es: 0 };
  // Texto que ya tenía la ventana antes de la prueba (debe descartarse).
  const old = { en: 'previous text that must be ignored', es: 'texto anterior que se debe descartar' };
  setInterval(() => {
    if (!on || t0 == null) return;
    const now = performance.now() - t0;
    for (const lang of ['en', 'es']) {
      let n = shown[lang];
      while (n < lc[lang].length && lc[lang][n].at <= now) n++;
      if (n === shown[lang]) continue;
      shown[lang] = n;
      send({ type: 'lc', lang, text: (old[lang] + ' ' + lc[lang].slice(0, n).map((x) => x.w).join(' ')).split(' ').slice(-60).join(' ') });
    }
  }, 40);
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
    postMessage: (m) => {
      if (m.type === 'lc-hello') setTimeout(() => send({ type: 'lc-hello', version: '0.8.0', liveCaptions: true, audioInfo: true }), 10);
      // Ruta del audio (programa 0.8): el audio de la prueba suena por la salida predeterminada.
      if (m.type === 'audio-info') setTimeout(() => send({ type: 'audio-info', lcMode: 3,
        outputs: [{ id: 'aur', name: 'Auriculares (Jabra Evolve2 30)', def: true, com: true, peak: 0.42 }, { id: 'alt', name: 'Altavoces (Realtek(R) Audio)', def: false, com: false, peak: 0 }],
        inputs: [{ id: 'cab', name: 'CABLE Output (VB-Audio Virtual Cable)', def: true, com: true, peak: 0 }] }), 200);
      if (m.type === 'lc-start') {
        on = true;
        setTimeout(() => { send({ type: 'lc-status', state: 'ready', detail: 'inglés y español (simulado)' }); for (const l of ['en', 'es']) send({ type: 'lc', lang: l, text: old[l], baseline: true }); }, 300);
      }
      if (m.type === 'lc-stop') on = false;
    },
  };
}

const browser = await chromium.launch({ args: ['--no-proxy-server', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(hostMock, { segments: REF.segments, lat: 700 });
await page.goto('http://127.0.0.1:8123/prueba.html#precision');
await page.evaluate(() => { document.getElementById('op-precision').open = true; });
await page.waitForFunction(() => !document.getElementById('lc-caja').hidden, null, { timeout: 30000 });
// Audio propio (el mismo archivo de referencia, como si fuera de la persona) y su texto correcto, con etiquetas.
await page.waitForFunction(() => !document.getElementById('elegir').disabled);
await page.setInputFiles('#archivo', path.join(ROOT, REF.archivo));
await page.waitForFunction(() => !document.getElementById('propio').hidden);
await page.fill('#referencia', REF.segments.map((s) => `${s.lang.toUpperCase()}: ${s.text}`).join('\n'));
await page.click('#empezar');
await page.waitForFunction(() => !document.getElementById('informe-caja').hidden, null, { timeout: (REF.segundos + 240) * 1000 });
const report = await page.inputValue('#informe');
await browser.close();
server.close();
fs.writeFileSync('/tmp/informe-prueba-lc.txt', report);
console.log(report.split('\nTEXTO RECONOCIDO')[0]);
console.log('Errores de JavaScript:', errors.length ? errors.slice(0, 5) : 'ninguno');
