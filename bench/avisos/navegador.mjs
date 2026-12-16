// Prueba de los avisos que se solucionan solos (v1.3.0) en la aplicación real (index.html en Chromium), con un
// sustituto del programa para Windows 0.7 (window.chrome.webview) y el audio de la prueba estándar por un micrófono
// falso. Comprueba:
//   1. Live Captions sorda: la página pide oír el micrófono al abrirla (lc-start con mode 2), la primera vez que no
//      oye nada pide lc-fix (activar micrófono y sonido del equipo) y lo recuerda; la segunda vez muestra el aviso
//      con «Volver a abrir Live Captions» y el enlace a ayuda.html#live-captions.
//   2. Live Captions no se abre: la página la vuelve a abrir sola (lc-restart) sin mostrar ningún aviso.
//   3. «Buscar actualizaciones»: página al día, página con versión nueva y programa al día.
//   4. Dos pestañas: «Detener la otra pestaña» detiene la otra.
//   5. Tarjeta gráfica (WebGPU y Whisper simulados): una primera prueba lenta ya no la descarta (se repite sola y
//      basta una rápida); tres pruebas lentas sí, con el aviso «Volver a probar la tarjeta gráfica».
//   6. Ningún error de JavaScript.
//
// Uso: MODELS=<carpeta con los modelos Kroko> ORT=<onnxruntime-web/dist> node bench/avisos/navegador.mjs
// (los mismos que bench/lc-hybrid/navegador.mjs).

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { REFERENCIA } from '../../js/bench-ref.js';
import { serve } from '../lc-hybrid/servidor.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = process.env.MODELS, ORT = process.env.ORT;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT (ver el comentario del principio).'); process.exit(2); }
const URL0 = 'http://127.0.0.1:8123/?pruebas';
const server = await serve(ROOT, MODELS, ORT);
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'BIEN ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`); };

// Sustituto del programa 0.7. lc: 'sorda' (Live Captions abierta, nunca escribe) o 'error' (la primera apertura falla).
// route: programa 0.8 con la llamada sonando en unos auriculares que no son la salida predeterminada.
function hostMock({ lc, route }) {
  const listeners = [];
  const send = (data) => listeners.forEach((fn) => fn({ data }));
  window.__sent = [];
  let opens = 0;
  window.chrome = window.chrome || {};
  window.chrome.webview = {
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
    postMessage: (m) => {
      window.__sent.push(m);
      if (m.type === 'lc-hello') setTimeout(() => send({ type: 'lc-hello', version: route ? '0.8.0' : '0.7.0', liveCaptions: true, loopback: true, floating: true, outputs: true, audioInfo: !!route }), 10);
      if (m.type === 'audio-info') {
        const def = window.__def || 'alt';
        setTimeout(() => send({ type: 'audio-info', lcMode: 3,
          outputs: [{ id: 'alt', name: 'Altavoces (Realtek(R) Audio)', def: def === 'alt', com: def === 'alt', peak: 0 }, { id: 'aur', name: 'Auriculares (Jabra Evolve2 30)', def: def === 'aur', com: def === 'aur', peak: 0.31 }],
          inputs: [{ id: 'cab', name: 'CABLE Output (VB-Audio Virtual Cable)', def: true, com: true, peak: 0 }, { id: 'jab', name: 'Micrófono (Jabra Evolve2 30)', def: false, com: false, peak: 0 }] }), Math.min(m.ms || 0, 300));
      }
      if (m.type === 'audio-default') { window.__def = m.device; setTimeout(() => send({ type: 'audio-default', ok: true }), 50); }
      if (m.type === 'lc-start' || m.type === 'lc-fix' || m.type === 'lc-restart') {
        opens++;
        send({ type: 'lc-status', state: 'starting', detail: '' });
        const fail = lc === 'error' && opens === 1;
        setTimeout(() => send({ type: 'lc-status', state: fail ? 'error' : 'ready', detail: fail ? 'Live Captions no abrió su ventana' : 'inglés y español' }), 300);
      }
      if (m.type === 'upd-check') {
        send({ type: 'upd', state: 'checking', version: '0.7.0' });
        setTimeout(() => send({ type: 'upd', state: 'none', version: '0.7.0' }), 300);
      }
    },
  };
}

async function newPage(browser, mock) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    if (!localStorage.getItem('ip.settings.v1')) localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: 'mic', view: 'docked', settingsVersion: 8, historyMode: 'auto', lcLive: true }));
  });
  if (mock) await page.addInitScript(hostMock, mock);
  await page.goto(URL0);
  return { page, errors };
}
const launch = () => chromium.launch({
  args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${path.join(ROOT, REFERENCIA.archivo)}`, '--autoplay-policy=no-user-gesture-required'],
});
const note = (page) => page.evaluate(() => { const n = document.querySelector('#workspace [data-note]'); return n && !n.hidden ? { text: n.firstElementChild.textContent, links: [...n.querySelectorAll('a')].map((a) => a.getAttribute('href')), buttons: [...n.querySelectorAll('.note-actions button')].map((b) => b.textContent) } : null; });
const start = (page) => page.locator('#workspace [data-action="start"], [data-action="start"]').first().click();

// 1. Live Captions sorda.
{
  const browser = await launch();
  const { page, errors } = await newPage(browser, { lc: 'sorda' });
  await start(page);
  await page.waitForFunction(() => window.__sent.some((m) => m.type === 'lc-start'), null, { timeout: 120000 });
  const startMsg = await page.evaluate(() => window.__sent.find((m) => m.type === 'lc-start'));
  ok('lc-start pide oír el micrófono (fuente: micrófono)', startMsg.mode === 2, `mode ${startMsg.mode}`);
  await page.waitForFunction(() => window.__sent.some((m) => m.type === 'lc-fix'), null, { timeout: 90000 }).catch(() => {});
  const fixed = await page.evaluate(() => ({ fix: window.__sent.some((m) => m.type === 'lc-fix'), saved: localStorage.getItem('ip.lc.oye-todo') }));
  const n1 = await note(page);
  ok('Live Captions sorda: se corrige sola (lc-fix) y se recuerda', fixed.fix && fixed.saved === '1', n1 && n1.text.slice(0, 120));
  ok('el aviso enlaza a la ayuda', !!(n1 && n1.links.includes('ayuda.html#live-captions')));
  await page.waitForFunction(() => { const n = document.querySelector('#workspace [data-note]'); return n && !n.hidden && /sigue sin oír/.test(n.textContent); }, null, { timeout: 90000 }).catch(() => {});
  const n2 = await note(page);
  ok('si sigue sorda: aviso con «Volver a abrir Live Captions»', !!(n2 && /sigue sin oír/.test(n2.text) && n2.buttons.includes('Volver a abrir Live Captions')), n2 && n2.text.slice(0, 160));
  ok('sin errores de JavaScript (Live Captions sorda)', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// 1b. Live Captions sorda porque la llamada suena en unos auriculares que no son la salida predeterminada (programa 0.8).
{
  const browser = await launch();
  const { page, errors } = await newPage(browser, { lc: 'sorda', route: true });
  await page.evaluate(() => document.getElementById('route-check').click());
  await page.waitForFunction(() => !document.getElementById('route-info').hidden, null, { timeout: 15000 }).catch(() => {});
  const info = await page.evaluate(() => document.getElementById('route-info').textContent);
  const n0 = await note(page);
  ok('«Comprobar la ruta del audio»: salidas, micrófonos, qué oye Live Captions y el aviso', /Auriculares \(Jabra Evolve2 30\): 31 %/.test(info) && /CABLE Output.*predeterminada/.test(info) && /Live Captions oye: el sonido del equipo y el micrófono predeterminado/.test(info) && /AVISO: Suena audio en «Auriculares/.test(info) && /VB-Cable/.test(info)
    && !!(n0 && n0.buttons.some((b) => /Usar «Auriculares/.test(b))), info.replace(/\n/g, ' | ').slice(0, 400));
  await page.evaluate(() => { const n = document.querySelector('#workspace [data-note]'); if (n) n.hidden = true; });
  await start(page);
  await page.waitForFunction(() => window.__sent.some((m) => m.type === 'audio-default'), null, { timeout: 150000 }).catch(() => {});
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => ({ def: window.__sent.find((m) => m.type === 'audio-default'), restart: window.__sent.some((m) => m.type === 'lc-restart'), fix: window.__sent.some((m) => m.type === 'lc-fix') }));
  const n1 = await note(page);
  ok('Live Captions sorda por la salida: pasa sola los auriculares a predeterminada y vuelve a abrir Live Captions', !!(r.def && r.def.device === 'aur' && r.restart && !r.fix), JSON.stringify(r));
  ok('el aviso explica la salida y permite volver a la anterior', !!(n1 && /suena en «Auriculares/.test(n1.text) && n1.buttons.some((b) => /Volver a «Altavoces/.test(b)) && n1.links.includes('ayuda.html#live-captions')), n1 && n1.text.slice(0, 160));
  ok('sin errores de JavaScript (salida de la llamada)', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// 2. Live Captions no se abre la primera vez.
{
  const browser = await launch();
  const { page, errors } = await newPage(browser, { lc: 'error' });
  await start(page);
  await page.waitForFunction(() => window.__sent.some((m) => m.type === 'lc-restart'), null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const restarted = await page.evaluate(() => window.__sent.some((m) => m.type === 'lc-restart'));
  const n = await note(page);
  ok('Live Captions con error: se vuelve a abrir sola sin aviso', restarted && !n, n ? n.text.slice(0, 120) : '');
  ok('sin errores de JavaScript (error de Live Captions)', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// 3. Buscar actualizaciones.
{
  const browser = await launch();
  const { page, errors } = await newPage(browser, { lc: 'sorda' });
  // Ajustes › Versión y actualizaciones (fila plegada) › Buscar actualizaciones.
  await page.locator('#open-settings').click();
  await page.locator('#update-section > summary').click();
  await page.locator('#upd-check').click();
  await page.waitForFunction(() => /al día/.test(document.getElementById('upd-status').textContent) && /programa para Windows está al día/.test(document.getElementById('upd-status').textContent), null, { timeout: 15000 }).catch(() => {});
  const s1 = await page.evaluate(() => ({ text: document.getElementById('upd-status').textContent, versions: document.getElementById('upd-versions').textContent, apply: !document.getElementById('upd-apply').hidden }));
  ok('actualizaciones: página y programa al día', /La aplicación está al día \(v1\.\d+\.\d+\)/.test(s1.text) && /programa para Windows está al día/.test(s1.text) && !s1.apply, `${s1.versions} · ${s1.text}`);
  await page.route('**/index.html?comprobar=*', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<a id="app-version">v9.9.9</a>' }));
  await page.locator('#upd-check').click();
  await page.waitForFunction(() => /9\.9\.9/.test(document.getElementById('upd-status').textContent), null, { timeout: 15000 }).catch(() => {});
  const s2 = await page.evaluate(() => ({ text: document.getElementById('upd-status').textContent, apply: !document.getElementById('upd-apply').hidden }));
  ok('actualizaciones: versión nueva de la página con «Actualizar ahora»', /versión nueva de la aplicación: v9\.9\.9/.test(s2.text) && s2.apply, s2.text);
  ok('sin errores de JavaScript (actualizaciones)', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// 4. Dos pestañas (mismo contexto: mismo origen y mismo bloqueo).
{
  const browser = await launch();
  const ctx = await browser.newContext();
  const open = async () => {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(() => {
      if (!localStorage.getItem('ip.settings.v1')) localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: 'mic', view: 'docked', settingsVersion: 8, historyMode: 'auto' }));
    });
    await page.goto(URL0);
    return { page, errors };
  };
  const a = await open();
  await start(a.page);
  await a.page.waitForFunction(() => document.body.dataset.running === 'true', null, { timeout: 120000 });
  const b = await open();
  await start(b.page);
  await b.page.waitForFunction(() => { const n = document.querySelector('#workspace [data-note]'); return n && !n.hidden && /otra pestaña/.test(n.textContent); }, null, { timeout: 120000 }).catch(() => {});
  const n = await note(b.page);
  ok('dos pestañas: aviso con «Detener la otra pestaña»', !!(n && n.buttons.includes('Detener la otra pestaña')), n && n.text.slice(0, 100));
  if (n) await b.page.locator('#workspace [data-note] .note-actions button').first().click();
  await a.page.waitForFunction(() => document.body.dataset.running === 'false', null, { timeout: 10000 }).catch(() => {});
  ok('la otra pestaña se detiene', await a.page.evaluate(() => document.body.dataset.running === 'false'));
  ok('sin errores de JavaScript (dos pestañas)', a.errors.length + b.errors.length === 0, [...a.errors, ...b.errors].slice(0, 3).join(' | '));
  await browser.close();
}

// 5. Tarjeta gráfica simulada. speeds: lo que tarda cada prueba de velocidad (la de la carga y las repetidas).
for (const [name, speeds, expectReady] of [
  ['4 s por frase (como la RX 9070 en el programa) → corrección diferida', [4100], 'diferida'],
  ['primera prueba muy lenta, segunda rápida', [9500, 800], 'normal'],
  ['las tres pruebas muy lentas', [12000, 9800, 9400], false]]) {
  const browser = await launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: 'mic', view: 'docked', settingsVersion: 8, historyMode: 'auto' }));
    // Resultado «lenta: 4,1 s» guardado por la v1.3.0: ya no debe impedir la corrección.
    if (!sessionStorage.getItem('gpu-sembrado')) { sessionStorage.setItem('gpu-sembrado', '1'); localStorage.setItem('ip.gpu.v1', JSON.stringify({ key: 'amd|rdna-4||prueba', ms: 4100, at: Date.now() })); }
    const adapter = { isFallbackAdapter: false, info: { vendor: 'amd', architecture: 'rdna-4', device: '', description: 'prueba' }, features: new Set(['shader-f16']) };
    Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => adapter }, configurable: true });
    Object.defineProperty(navigator, 'deviceMemory', { value: 16, configurable: true });
  });
  // Whisper simulado: sin modelo, responde a la carga y a las pruebas con los tiempos indicados.
  await page.route('**/js/asr-worker.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin' }, body: `
    const speeds = ${JSON.stringify(speeds)}; let n = 0;
    self.onmessage = (e) => { const m = e.data;
      if (m.type === 'load') setTimeout(() => self.postMessage({ type: 'ready', device: 'webgpu', model: 'turbo', warmMs: speeds[n++], warmParts: { audio: 300, codificador: 2900, texto: 900 }, gpu: { name: 'amd rdna-4', f16: true } }), 300);
      else if (m.type === 'bench') setTimeout(() => self.postMessage({ type: 'bench', ms: speeds[Math.min(n++, speeds.length - 1)] }), 100);
      else if (m.type === 'transcribe') self.postMessage({ type: 'result', id: m.id, kind: m.kind, segment: m.segment, text: '', lang: '', ms: 10, seconds: m.audio.length / 16000 });
    };` }));
  await page.goto('http://127.0.0.1:8123/');
  await start(page);
  await page.waitForTimeout(expectReady ? 15000 : 45000);
  const r = await page.evaluate(() => ({ info: document.getElementById('engine-info').textContent, slow: JSON.parse(localStorage.getItem('ip.gpu.v1') || 'null') }));
  const n = await note(page);
  const remembered = r.slow && r.slow.ms > 8000;
  if (expectReady) ok(`tarjeta gráfica: ${name}`, /corrección con/.test(r.info) && !/sin corrección/.test(r.info) && (expectReady === 'diferida') === /diferida/.test(r.info) && !remembered && !n, `${r.info}${n ? ' · aviso: ' + n.text.slice(0, 80) : ''}`);
  else ok(`tarjeta gráfica: ${name} → Kroko, aviso con «Volver a probar»`, /sin corrección/.test(r.info) && remembered && !!(n && n.buttons.includes('Volver a probar la tarjeta gráfica')), `${r.info} · ${n ? n.text.slice(0, 160) : 'sin aviso'}`);
  ok(`sin errores de JavaScript (${name})`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

server.close();
const bad = results.filter((r) => !r.pass);
console.log(`\n${results.length - bad.length} de ${results.length} comprobaciones correctas.`);
process.exit(bad.length ? 1 : 0);
