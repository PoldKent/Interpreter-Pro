// Corrección por tramos de las frases con dos idiomas (v1.4.1) en la aplicación real (index.html en Chromium), con
// la tarjeta gráfica y Whisper simulados y el audio de la prueba exigente por un micrófono falso. Comprueba:
//   1. Las frases en las que Kroko oye inglés y español se envían a Whisper por tramos (kind 'parts'): tramos
//      seguidos, sin huecos, que cubren todo el audio de la frase, con idiomas alternos.
//   2. Ninguna frase se queda pendiente (atenuada) al terminar.
//   3. Ningún error de JavaScript.
// La decisión de cada tramo (chooseParts) se mide aparte con el audio real: bench/streaming/split-whisper.mjs.
//
// Uso: MODELS=<carpeta con los modelos Kroko> ORT=<onnxruntime-web/dist> node bench/tramos/navegador.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { REFERENCIA_EXIGENTE } from '../../js/bench-ref.js';
import { serve } from '../lc-hybrid/servidor.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = process.env.MODELS, ORT = process.env.ORT;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT (ver el comentario del principio).'); process.exit(2); }
const SECONDS = Number(process.env.SEGUNDOS || 75);
const server = await serve(ROOT, MODELS, ORT);
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'BIEN ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`); };

const browser = await chromium.launch({
  args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${path.join(ROOT, REFERENCIA_EXIGENTE.archivo)}`, '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => {
  localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: 'mic', view: 'docked', settingsVersion: 8, historyMode: 'auto', idlePause: false }));
  const adapter = { isFallbackAdapter: false, info: { vendor: 'amd', architecture: 'rdna-4', device: '', description: 'prueba' }, features: new Set(['shader-f16']) };
  Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => adapter }, configurable: true });
  Object.defineProperty(navigator, 'deviceMemory', { value: 16, configurable: true });
  window.__tramos = [];
  new BroadcastChannel('prueba-tramos').onmessage = (e) => window.__tramos.push(e.data);
});
// Whisper simulado y rápido (0,5 s por frase): la frase entera no se corrige (texto vacío); cada tramo devuelve
// «tramo <idioma>» y queda registrado para la comprobación.
await page.route('**/js/asr-worker.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin' }, body: `
  const log = new BroadcastChannel('prueba-tramos');
  self.onmessage = (e) => { const m = e.data;
    if (m.type === 'load') setTimeout(() => self.postMessage({ type: 'ready', device: 'webgpu', model: 'turbo', warmMs: 500, gpu: { name: 'amd rdna-4', f16: true } }), 300);
    else if (m.type === 'transcribe' && m.kind === 'parts') {
      if (!String(m.segment).startsWith('turno-')) log.postMessage({ segment: m.segment, samples: m.audio.length, pieces: m.pieces });
      setTimeout(() => self.postMessage({ type: 'result', id: m.id, kind: 'parts', segment: m.segment, parts: m.pieces.map((p) => ({ text: 'tramo ' + p.lang, lang: p.lang })), text: '', lang: m.pieces[0].lang, ms: 300, seconds: m.audio.length / 16000 }), 300);
    } else if (m.type === 'transcribe') setTimeout(() => self.postMessage({ type: 'result', id: m.id, kind: m.kind, segment: m.segment, text: '', lang: '', ms: 500, seconds: m.audio.length / 16000 }), 500);
  };` }));
await page.goto('http://127.0.0.1:8123/');
await page.locator('[data-action="start"]:visible').first().click();
await page.waitForFunction(() => /corrección con/.test(document.getElementById('engine-info').textContent), null, { timeout: 120000 }).catch(() => {});
ok('corrección con la tarjeta gráfica (simulada) activa', await page.evaluate(() => /corrección con/.test(document.getElementById('engine-info').textContent)));
await page.waitForTimeout(SECONDS * 1000);
await page.evaluate(() => window.__ip.stop());
await page.waitForTimeout(4000);
const r = await page.evaluate(() => ({
  tramos: window.__tramos,
  lines: window.__ip.transcript.lines.map((l) => ({ text: l.text, lang: l.lang, pending: !!l.pending })),
}));
const good = r.tramos.filter((t) => t.pieces.length >= 2 && t.pieces[0].from === 0 && t.pieces[t.pieces.length - 1].to === t.samples
  && t.pieces.every((p, i) => p.to >= p.from && (i === 0 || (p.from === t.pieces[i - 1].to && p.lang !== t.pieces[i - 1].lang))));
ok('frases con dos idiomas enviadas por tramos', r.tramos.length >= 3 && good.length === r.tramos.length, `${r.tramos.length} frases; ${r.tramos.map((t) => t.pieces.map((p) => `${p.lang} ${((p.to - p.from) / 16000).toFixed(1)} s`).join(' + ')).join(' | ')}`);
const pending = r.lines.filter((l) => l.pending);
ok('ninguna frase pendiente al terminar', pending.length === 0, `${r.lines.length} líneas; pendientes: ${pending.map((l) => l.text).join(' | ')}`);
// v1.5.0: un tramo de Whisper sin ninguna palabra en común con un tramo de Kroko de 3 palabras o más es otra frase
// (traducción o texto inventado) y se queda Kroko; con tramos de Kroko de 1 o 2 palabras vale Whisper.
const kept = r.lines.filter((l) => !/^tramo (en|es)$/.test(l.text) && l.text.split(' ').length >= 3).length;
ok('los tramos largos que no coinciden se quedan con Kroko', kept >= 3, r.lines.slice(0, 6).map((l) => `[${l.lang}] ${l.text}`).join(' | '));
ok('sin errores de JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
server.close();
const bad = results.filter((x) => !x.pass);
console.log(`\n${results.length - bad.length} de ${results.length} comprobaciones correctas.`);
process.exit(bad.length ? 1 : 0);
