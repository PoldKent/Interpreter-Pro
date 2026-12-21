// Fallos corregidos en la revisión completa del código (v1.12.0), en la aplicación real (index.html en Chromium) con un
// micrófono falso. Comprueba:
//   1. Subtítulos: si la frase termina mientras la línea en vivo está seleccionada, la línea se vacía al soltarla.
//   2. Historial: nunca pasa de 5000 frases, se guarda al salir de la página y no se reescribe tras «Borrar todo».
//   3. Informes: uno rechazado por el servidor no bloquea la cola y no se pierde el que llega durante un envío.
//   4. Kroko: si el proceso de un modelo se cierra a mitad de la escucha, se vuelve a cargar solo, sigue escribiendo y
//      ninguna frase queda pendiente.
//   5. Grabación: Detener y Empezar enseguida no apaga la captura nueva; si el audio no se puede guardar, se avisa con
//      ayuda y botón.
//   6. Corrección con la tarjeta gráfica (simulada): desactivarla mientras carga y volver a activarla funciona.
//   7. Ningún error de JavaScript.
// Uso: MODELS=<carpeta con los modelos Kroko> ORT=<onnxruntime-web 1.22.0/dist> node bench/depuracion/navegador.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from '../lc-hybrid/servidor.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { MODELS, ORT } = process.env;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT (ver el comentario del principio).'); process.exit(2); }
const PORT = 8131;
const server = await serve(ROOT, MODELS, ORT, PORT);
let good = 0, bad = 0;
const ok = (name, pass, detail = '') => { if (pass) good++; else bad++; console.log(`${pass ? 'BIEN ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`); };

const browser = await chromium.launch({
  args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${path.join(ROOT, 'audio/referencia-prueba.wav')}`, '--autoplay-policy=no-user-gesture-required'],
});
const errors = [];
async function open(settings, gpu = false) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(([s, gpu]) => {
    if (!localStorage.getItem('ip.settings.v1')) localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: 'mic', view: 'docked', settingsVersion: 9, historyMode: 'auto', ...s }));
    if (!gpu) return;
    const adapter = { isFallbackAdapter: false, info: { vendor: 'amd', architecture: 'prueba', device: '', description: '' }, features: new Set(['shader-f16']) };
    Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => adapter }, configurable: true });
    Object.defineProperty(navigator, 'deviceMemory', { value: 16, configurable: true });
  }, [settings, gpu]);
  if (gpu) await page.route('**/js/asr-worker.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin' }, body: `
    self.onmessage = (e) => { const m = e.data;
      if (m.type === 'load') setTimeout(() => self.postMessage({ type: 'ready', device: 'webgpu', model: 'turbo', warmMs: 500, gpu: { name: 'prueba', f16: true } }), 4000);
      else if (m.type === 'transcribe') self.postMessage({ type: 'result', kind: m.kind, segment: m.segment, text: '', lang: 'en', ms: 50, seconds: m.audio.length / 16000 }); };` }));
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => window.__ip && window.__ip.transcript);
  return page;
}
const running = (page) => page.waitForFunction(() => document.body.dataset.running === 'true', null, { timeout: 60000 });
const start = async (page) => { await page.locator('[data-action="start"]:visible').first().click(); await running(page); };
const words = (page) => page.evaluate(() => window.__ip.transcript.lines.map((l) => l.text).join(' ').split(/\s+/).filter(Boolean).length);

// ---------- 1. Línea en vivo seleccionada ----------
let page = await open({});
await page.evaluate(() => { const ip = window.__ip; ip.showWorkspace(); ip.transcript.setLive('uno dos tres', 'es', true); });
await page.waitForTimeout(200);
await page.evaluate(() => {
  const r = document.createRange(); r.selectNodeContents(document.querySelector('#ws-captions .cap-live'));
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  window.__ip.transcript.add('Uno, dos, tres.', 'es');
});
const held = await page.evaluate(() => ({ live: document.querySelector('#ws-captions .cap-live').textContent, sel: String(getSelection()) }));
await page.evaluate(() => getSelection().removeAllRanges());
await page.waitForTimeout(200);
const freed = await page.evaluate(() => document.querySelector('#ws-captions .cap-live').textContent);
ok('línea en vivo seleccionada: no cambia mientras tanto y se vacía al soltarla', held.live === 'uno dos tres' && held.sel.includes('uno dos tres') && freed === '', JSON.stringify({ ...held, freed }));

// ---------- 2. Historial ----------
const trimmed = await page.evaluate(() => {
  const t = window.__ip.transcript;
  while (t.lines.length < 5000) t.lines.push({ id: t.nextId++, t: Date.now(), lang: 'es', text: `frase ${t.lines.length}` });
  const p = t.addPending(900001, 'frase pendiente', 'es');
  return { n: t.lines.length, last: t.lines[t.lines.length - 1] === p };
});
ok('el historial no pasa de 5000 frases con frases pendientes', trimmed.n === 5000 && trimmed.last, JSON.stringify(trimmed));
await page.reload();
await page.waitForFunction(() => window.__ip && window.__ip.transcript);
const saved = await page.evaluate(() => { const l = window.__ip.transcript.lines; const x = l[l.length - 1]; return { n: l.length, text: x && x.text, pending: !!(x && x.pending) }; });
ok('la última frase se guarda al salir de la página, aunque estuviera pendiente', saved.text === 'frase pendiente' && !saved.pending && saved.n === 5000, JSON.stringify(saved));
await page.evaluate(() => { const t = window.__ip.transcript; t.add('otra', 'es'); t.freeze(); localStorage.removeItem('ip.transcript.v1'); t.add('y otra', 'es'); });
await page.reload();
await page.waitForFunction(() => window.__ip && window.__ip.transcript);
const wiped = await page.evaluate(() => window.__ip.transcript.lines.length);
ok('tras «Borrar todos los datos» el historial no se vuelve a escribir', wiped === 0, `${wiped} frases`);

// ---------- 3. Cola de informes ----------
const queue = await page.evaluate(async () => {
  const posted = [];
  const real = window.fetch;
  window.fetch = async (u, o) => {
    if (!String(u).includes('supabase.co')) return real(u, o);
    const r = JSON.parse(o.body);
    posted.push(r.id);
    // Mientras se envía «b» llega otro informe.
    if (r.id === 'b') { const q = JSON.parse(localStorage.getItem('ip.diag.queue')); q.push({ id: 'c' }); localStorage.setItem('ip.diag.queue', JSON.stringify(q)); }
    return { ok: r.id !== 'a', status: r.id === 'a' ? 400 : 201 };
  };
  localStorage.setItem('ip.diag.queue', JSON.stringify([{ id: 'a' }, { id: 'b' }]));
  const { diag } = await import('./js/diagnostics.js');
  diag.setOn(true);
  await new Promise((r) => setTimeout(r, 300));
  const left = diag.pending();
  diag.setOn(false);
  window.fetch = real;
  return { posted, left };
});
ok('informes: el rechazado no bloquea la cola y no se pierde ninguno', queue.posted.join() === 'a,b,c' && queue.left === 0, JSON.stringify(queue));

// ---------- 4. Proceso de Kroko cerrado ----------
await start(page);
await page.waitForFunction(() => window.__ip.transcript.lines.length >= 3, null, { timeout: 60000 });
const before = await words(page);
await page.evaluate(() => { const w = window.__ip.asr.live().workers; window.__old = w.en; w.en.dispatchEvent(new ErrorEvent('error', { message: 'fallo de prueba' })); });
await page.waitForFunction(() => { const w = window.__ip.asr.live().workers.en; return document.body.dataset.running === 'true' && w && w !== window.__old; }, null, { timeout: 60000 });
const note = await page.evaluate(() => (document.querySelector('[data-note]:not([hidden])') || {}).textContent || '');
await page.waitForFunction((n) => window.__ip.transcript.lines.map((l) => l.text).join(' ').split(/\s+/).length > n + 8, before, { timeout: 60000 }).catch(() => {});
const after = await words(page);
ok('Kroko: el proceso cerrado se vuelve a cargar solo y sigue escribiendo', after > before + 8 && /automáticamente/.test(note), `${before} → ${after} palabras; ${note.slice(0, 90)}`);
await page.evaluate(() => window.__ip.stop());
await page.waitForTimeout(4000);
const pend = await page.evaluate(() => window.__ip.transcript.lines.filter((l) => l.pending).length);
ok('Kroko: ninguna frase queda pendiente', pend === 0, `${pend}`);
await page.context().close();

// ---------- 5. Grabación ----------
page = await open({ historyMode: 'manual' });
await start(page);
await page.waitForTimeout(4000);
await page.evaluate(() => { window.__ip.stop(); [...document.querySelectorAll('[data-action="start"]')].find((b) => b.offsetParent).click(); });
await running(page);
await page.waitForTimeout(3000);
const cap = await page.evaluate(() => ({ live: window.__ip.capture.streams.some((s) => s.getAudioTracks().some((t) => t.readyState === 'live')), ctx: window.__ip.capture.ctx && window.__ip.capture.ctx.state, rec: !!window.__ip.recording }));
const w0 = await words(page);
await page.waitForFunction((n) => window.__ip.transcript.lines.map((l) => l.text).join(' ').split(/\s+/).length > n + 5, w0, { timeout: 40000 }).catch(() => {});
const w1 = await words(page);
ok('grabación: Detener y Empezar enseguida mantiene la captura', cap.live && cap.ctx === 'running' && cap.rec && w1 > w0 + 5, `${JSON.stringify(cap)}; ${w0} → ${w1} palabras`);
await page.evaluate(() => {
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (v) { if (this.name === 'chunks') throw new DOMException('sin espacio', 'QuotaExceededError'); return put.apply(this, arguments); };
  window.__ip.stop();
});
await page.waitForTimeout(1500);
const full = await page.evaluate(() => { const n = document.querySelector('[data-note]:not([hidden])'); return n ? { text: n.textContent, help: (n.querySelector('a') || {}).href, buttons: n.querySelectorAll('.note-actions button').length } : null; });
ok('grabación: si el audio no se puede guardar, se avisa con ayuda y botón', !!full && /guardar el audio/.test(full.text) && /#grabaciones$/.test(full.help) && full.buttons === 1, JSON.stringify(full));
await page.context().close();

// ---------- 6. Corrección desactivada mientras carga ----------
page = await open({}, true);
await start(page);
const c1 = await page.evaluate(() => window.__ip.corrector.state);
const toggle = (on) => page.evaluate((on) => { const el = document.querySelector('input[data-setting="asrRefine"]'); el.checked = on; el.dispatchEvent(new Event('input', { bubbles: true })); }, on);
await page.evaluate(() => window.__ip.stop());
await toggle(false);
await start(page);
const c2 = await page.evaluate(() => ({ engine: window.__ip.settings.engine, state: window.__ip.corrector.state }));
await page.evaluate(() => window.__ip.stop());
await toggle(true);
await start(page);
const c3 = await page.waitForFunction(() => window.__ip.corrector.state === 'ready', null, { timeout: 15000 }).then(() => 'ready', () => page.evaluate(() => window.__ip.corrector.state));
ok('la corrección con la tarjeta gráfica vuelve tras desactivarla mientras cargaba', c1 === 'loading' && c2.engine === 'kroko' && c2.state === 'idle' && c3 === 'ready', JSON.stringify({ c1, c2, c3 }));

ok('ningún error de JavaScript', errors.length === 0, errors.join(' | '));
console.log(`\n${good} bien, ${bad} mal`);
await browser.close();
server.close();
process.exit(bad ? 1 : 0);
