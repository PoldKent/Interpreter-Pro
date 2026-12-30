// Corrección por turnos completos (v1.29.0) en la aplicación real (index.html en Chromium), con la tarjeta gráfica y
// Whisper simulados y el audio de la prueba exigente por un micrófono falso. Whisper simulado no corrige las frases y
// devuelve cada turno en mayúsculas, así se ve qué líneas cambió. Comprueba:
//   1. Se envían turnos de varias frases, de 20 s como mucho, y su texto llega a las líneas que ya se veían.
//   2. No aparecen ni desaparecen líneas, ninguna queda pendiente y no se pierden palabras.
//   3. Ningún error de JavaScript.
//
// Uso: MODELS=<carpeta con los modelos Kroko> ORT=<onnxruntime-web/dist> node bench/turnos/navegador.mjs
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
  window.__turnos = [];
  const canal = new BroadcastChannel('prueba-turnos');
  canal.onmessage = (e) => { if (!e.data.samples) return; const t = window.__ip.sentTurns.get(e.data.segment), n = window.__ip.transcript.lines.length; window.__turnos.push({ ...e.data, items: t.items.length, kroko: t.kroko, lang: t.lang, n }); canal.postMessage({ segment: e.data.segment, text: t.kroko.toUpperCase() }); };
});
await page.route('**/js/asr-worker.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin' }, body: `
  const canal = new BroadcastChannel('prueba-turnos'); const espera = new Map();
  canal.onmessage = (e) => { const m = espera.get(e.data.segment); if (!m || !e.data.text) return; espera.delete(e.data.segment);
    self.postMessage({ type: 'result', id: m.id, kind: 'parts', segment: m.segment, parts: [{ text: e.data.text, lang: m.lang }], text: '', lang: m.lang, ms: 300, seconds: m.seconds }); };
  self.onmessage = (e) => { const m = e.data;
    if (m.type === 'load') setTimeout(() => self.postMessage({ type: 'ready', device: 'webgpu', model: 'turbo', warmMs: 500, gpu: { name: 'amd rdna-4', f16: true } }), 300);
    else if (m.type === 'transcribe' && String(m.segment).startsWith('turno-')) { espera.set(m.segment, { id: m.id, segment: m.segment, lang: m.pieces[0].lang, seconds: m.audio.length / 16000 }); canal.postMessage({ segment: m.segment, samples: m.audio.length }); }
    else if (m.type === 'transcribe') setTimeout(() => self.postMessage({ type: 'result', id: m.id, kind: m.kind, segment: m.segment, text: '', lang: '', parts: (m.pieces || []).map((p) => ({ text: '', lang: p.lang })), ms: 300, seconds: m.audio.length / 16000 }), 300);
  };` }));
await page.goto('http://127.0.0.1:8123/');
await page.locator('[data-action="start"]:visible').first().click();
await page.waitForFunction(() => /corrección con/.test(document.getElementById('engine-info').textContent), null, { timeout: 120000 }).catch(() => {});
ok('corrección con la tarjeta gráfica (simulada) activa', await page.evaluate(() => /corrección con/.test(document.getElementById('engine-info').textContent)));
await page.waitForTimeout(SECONDS * 1000);
await page.evaluate(() => window.__ip.stop());
await page.waitForTimeout(6000);
const r = await page.evaluate(() => ({ turnos: window.__turnos, info: document.getElementById('engine-info').textContent, lines: window.__ip.transcript.lines.map((l) => ({ text: l.text, lang: l.lang, pending: !!l.pending })) }));
const upper = r.lines.filter((l) => l.text === l.text.toUpperCase());
ok('se envían turnos de varias frases, de 20 s como mucho', r.turnos.length >= 2 && r.turnos.every((t) => t.samples <= 20.3 * 16000) && r.turnos.some((t) => t.items >= 2), r.turnos.map((t) => `${t.lang} ${t.items} tramos ${(t.samples / 16000).toFixed(1)} s`).join(' | '));
ok('el texto del turno llega a sus líneas', upper.length >= r.turnos.reduce((n, t) => n + t.items, 0) * 0.8, `${upper.length} de ${r.lines.length} líneas; ${r.info}`);
const words = (t) => t.toUpperCase().replace(/[^A-ZÑÁÉÍÓÚÜ0-9 ]/g, '').split(/\s+/).filter(Boolean).join(' ');
const all = words(r.lines.map((l) => l.text).join(' '));
ok('no se pierden ni se repiten palabras', r.turnos.every((t) => all.split(words(t.kroko)).length === 2), r.turnos.filter((t) => all.split(words(t.kroko)).length !== 2).map((t) => t.kroko).join(' | '));
const pending = r.lines.filter((l) => l.pending);
ok('ninguna frase pendiente al terminar', pending.length === 0, `${r.lines.length} líneas`);
ok('sin errores de JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
server.close();
const bad = results.filter((x) => !x.pass);
console.log(`\n${results.length - bad.length} de ${results.length} comprobaciones correctas.`);
process.exit(bad.length ? 1 : 0);
