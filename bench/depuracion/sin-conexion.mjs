// Uso sin conexión (coi-sw.js, v1.12.0): la página se sirve sin cabeceras de aislamiento, como en GitHub Pages; después
// de una visita se corta el servidor y se abre de nuevo. Comprueba:
//   1. Con conexión: aislamiento de origen activo (varios núcleos) y copia de la página guardada, sin modelos.
//   2. Sin servidor: la página abre, sigue aislada, carga Kroko desde el equipo y escribe subtítulos; la ayuda abre.
//   3. «Buscar actualizaciones» no toma la copia por una respuesta del servidor.
//   4. Al volver la conexión se usa la versión nueva, no la copia.
//   5. Las bibliotecas de la CDN se guardan una vez y después no se piden (service worker con una red simulada).
//   6. El corrector de la traducción: tres errores seguidos lo vuelven a cargar sin perder las frases que esperan.
// Uso: MODELS=<carpeta con los modelos Kroko> ORT=<onnxruntime-web 1.22.0/dist> node bench/depuracion/sin-conexion.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from '../lc-hybrid/servidor.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { MODELS, ORT } = process.env;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT (ver el comentario del principio).'); process.exit(2); }
const PORT = 8132, URL0 = `http://127.0.0.1:${PORT}/`;
let good = 0, bad = 0;
const ok = (name, pass, detail = '') => { if (pass) good++; else bad++; console.log(`${pass ? 'BIEN ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`); };

let server = await serve(ROOT, MODELS, ORT, PORT, { isolated: false });
const browser = await chromium.launch({
  args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${path.join(ROOT, 'audio/referencia-prueba.wav')}`, '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext();
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => { if (!localStorage.getItem('ip.settings.v1')) localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: 'mic', view: 'docked', settingsVersion: 9, historyMode: 'auto' })); });
await page.goto(URL0);
await page.waitForFunction(() => window.crossOriginIsolated && window.__ip && window.__ip.transcript, null, { timeout: 30000 });
const listen = async () => {
  await page.locator('[data-action="start"]:visible').first().click();
  await page.waitForFunction(() => window.__ip.transcript.lines.length >= 2, null, { timeout: 60000 });
  await page.evaluate(() => window.__ip.stop());
};
await listen();
await page.waitForTimeout(1500);
const kept = await page.evaluate(async () => (await (await caches.open('interpreter-pro-app-v1')).keys()).map((r) => new URL(r.url).pathname));
ok('aislamiento activo y página guardada, sin modelos ni audios', kept.includes('/') && kept.includes('/js/main.js') && kept.includes('/ayuda.html') && !kept.some((p) => /\.(gz|wav)$/.test(p)), `${kept.length} archivos`);
const bytes = await page.evaluate(async () => { const m = await import('./js/data-reset.js'); return m.modelBytes(); });
ok('la copia de la página no se cuenta como modelos', bytes < 230e6, `${(bytes / 1e6).toFixed(0)} MB`);

const down = () => new Promise((r) => { server.close(r); server.closeAllConnections(); });
await down();
await page.reload();
const off = await page.waitForFunction(() => window.crossOriginIsolated && window.__ip && window.__ip.transcript, null, { timeout: 20000 }).then(() => true, () => false);
ok('sin conexión, la aplicación abre y sigue aislada', off);
const n0 = await page.evaluate(() => { window.__ip.transcript.clear(); return window.__ip.transcript.lines.length; });
await listen().catch((e) => errors.push(e.message));
const heard = await page.evaluate(() => window.__ip.transcript.lines.map((l) => l.text).join(' '));
ok('sin conexión, escribe subtítulos', n0 === 0 && heard.length > 20, heard.slice(0, 80));
const upd = await page.evaluate(async () => fetch('./index.html?comprobar=1', { cache: 'no-store' }).then(() => 'respuesta', () => 'sin conexión'));
ok('buscar actualizaciones sin conexión no usa la copia', upd === 'sin conexión', upd);
const help = await context.newPage();
await help.goto(`${URL0}ayuda.html#descarga`);
ok('sin conexión, la ayuda abre', /Ayuda/.test(await help.title()), await help.title());
await help.close();

server = await serve(ROOT, MODELS, ORT, PORT, { isolated: false });
await page.evaluate(async () => { const c = await caches.open('interpreter-pro-app-v1'); await c.put(new URL('./js/clipboard.js', location.href).href, new Response('copia antigua')); });
const fresh = await page.evaluate(async () => (await fetch('./js/clipboard.js')).text());
ok('con conexión se usa siempre la versión del servidor', !/copia antigua/.test(fresh));
ok('ningún error de JavaScript', errors.length === 0, errors.join(' | '));
await browser.close();
await down();

// ---------- 5. Bibliotecas de la CDN ----------
{
  const store = new Map(), handlers = {};
  let asked = 0;
  const res = (type) => ({ status: 200, type, headers: new Headers(), body: null, clone() { return this; } });
  const cache = { match: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); }, add: async () => {} };
  const sandbox = { URL, Headers, Request, Response, Promise, console,
    caches: { open: async () => cache, match: async (k) => store.get(k) }, fetch: async () => { asked++; return res('cors'); } };
  sandbox.self = { addEventListener: (t, f) => { handlers[t] = f; }, location: { origin: 'https://poldkent.github.io' }, skipWaiting() {}, clients: { claim() {} } };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'coi-sw.js'), 'utf8'), sandbox);
  const get = async (url, mode = 'cors') => {
    let answer = null; const waits = [];
    handlers.fetch({ request: { url, mode, method: 'GET', cache: 'default', headers: new Headers() }, respondWith: (p) => { answer = p; }, waitUntil: (p) => waits.push(p) });
    const r = answer && await answer; await Promise.all(waits); return r;
  };
  const lib = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.mjs';
  await get(lib); await get(lib);
  await get('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
  const other = await get('https://huggingface.co/modelo.onnx');
  ok('bibliotecas de la CDN: se piden una sola vez; los modelos no pasan por aquí', asked === 2 && other === null, `${asked} peticiones, ${store.size} guardadas`);
}

// ---------- 6. Corrector de la traducción ----------
{
  let made = 0;
  globalThis.Worker = class {
    constructor() { this.id = ++made; }
    postMessage(m) {
      const reply = (d) => setTimeout(() => this.onmessage && this.onmessage({ data: d }), 1);
      if (m.type === 'load') reply({ type: 'ready' });
      else if (m.s.text === 'Good morning.' || this.id > 1) reply({ type: 'out', n: m.n, text: `Corregida ${m.s.text}` });
      else reply({ type: 'out', n: m.n, error: 'fallo' });
    }
    terminate() { this.onmessage = null; }
  };
  const { TrRefiner } = await import('../../js/tr-refiner.js');
  const lines = [1, 2, 3, 4].map((i) => ({ id: i, lang: 'es', text: `frase número ${i}`, trSrc: `frase número ${i}`, tr: `phrase number ${i}` }));
  const warn = console.warn; console.warn = () => {};
  const r = new TrRefiner({ lines, emit() {}, save() {} });
  for (const l of lines) r.submit(l, l.text, l.tr, '');
  await new Promise((x) => setTimeout(x, 300));
  console.warn = warn;
  ok('corrector de la traducción: se recarga tras tres errores y corrige la frase que esperaba', made === 2 && r.ready && /^Corregida/.test(lines[3].tr), `${made} procesos; «${lines[3].tr}»`);
  r.stop();
}
console.log(`\n${good} bien, ${bad} mal`);
process.exit(bad ? 1 : 0);
