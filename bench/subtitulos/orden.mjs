// Prueba de v1.11.0 en la aplicación real (index.html y ayuda.html en Chromium): orden de Ajustes, interruptor
// «Corregir cada frase con la tarjeta gráfica» (con una WebGPU simulada y sin ella) y la ayuda plegada con buscador.
// Uso: node bench/subtitulos/orden.mjs   (capturas en /tmp/orden-*.png)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const head = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
  const f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { ...head, 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8127);

let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { if (cond) ok++; else bad++; console.log(`${cond ? 'BIEN ' : 'FALLO'} ${name}${extra ? ' — ' + extra : ''}`); };
const browser = await chromium.launch();
const errors = [];

async function open(gpu) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((gpu) => {
    if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, introSeen: true, settingsVersion: 9 })); }
    const adapter = { features: new Set(['shader-f16']), info: { vendor: 'amd', architecture: 'rdna-4', device: '', description: 'simulada' }, isFallbackAdapter: false };
    Object.defineProperty(Navigator.prototype, 'gpu', { configurable: true, get: () => (gpu ? { requestAdapter: async () => adapter } : undefined) });
    Object.defineProperty(Navigator.prototype, 'deviceMemory', { configurable: true, get: () => 16 });
  }, gpu);
  await page.goto('http://127.0.0.1:8127/');
  await page.waitForTimeout(900);
  return page;
}
const row = (page, id) => page.evaluate((id) => {
  const r = document.getElementById(id); const i = r.querySelector('input');
  return { visible: r.getBoundingClientRect().height > 0 || getComputedStyle(r).display !== 'none', disabled: i.disabled, checked: i.checked, na: !r.querySelector('[data-gpu-na]').hidden };
}, id);

// Con tarjeta gráfica simulada.
let page = await open(true);
check('orden de las secciones', await page.evaluate(() => [...document.querySelectorAll('#settings-body > .set-sec h3')].map((h) => h.textContent).join(',')) === 'Audio,Transcripción,Traducción,Subtítulos,Historial');
check('idioma, texto en vivo y corrección en Transcripción', await page.evaluate(() => ['.set-sec [data-choice="lang"]', '[data-setting="live"]', '[data-setting="asrRefine"]'].every((s) => document.querySelector(s).closest('#asr-section'))));
check('tamaño de la traducción en Traducción', await page.evaluate(() => !!document.querySelector('[data-setting="trScale"]').closest('#tr-section')));
check('opciones de aspecto poco usadas, plegadas', await page.evaluate(() => { const d = document.getElementById('cap-more'); return !d.open && ['fontFamily', 'bold'].every((k) => d.querySelector(`[data-choice="${k}"]`)) && d.querySelector('[data-setting="showTimes"]'); }));
let r = await row(page, 'asr-gpu');
check('con tarjeta gráfica: corrección disponible y activada', !r.disabled && r.checked && !r.na, JSON.stringify(r));
check('con tarjeta gráfica: perfil con corrección', await page.evaluate(() => window.__ip.settings.engine) === 'hybrid');
await page.evaluate(() => document.querySelector('[data-setting="asrRefine"]').click());
check('desactivar la corrección: solo Kroko', await page.evaluate(() => window.__ip.settings.engine === 'kroko' && window.__ip.settings.asrRefine === false));
await page.reload(); await page.waitForTimeout(900);
check('se recuerda desactivada al recargar', await page.evaluate(() => window.__ip.settings.engine === 'kroko' && !document.querySelector('[data-setting="asrRefine"]').checked));
await page.evaluate(() => document.querySelector('[data-setting="asrRefine"]').click());
await page.waitForTimeout(100);
check('activarla de nuevo: vuelve la corrección', await page.evaluate(() => window.__ip.settings.engine) === 'hybrid');
r = await row(page, 'tr-gpu');
check('corrección de la traducción disponible', !r.disabled && !r.na, JSON.stringify(r));
await page.click('#ws-side-toggle'); await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('[data-setting="translate"]').click());
await page.waitForTimeout(200);
await page.locator('#asr-section').screenshot({ path: '/tmp/orden-transcripcion.png' });
await page.locator('#tr-section').screenshot({ path: '/tmp/orden-traduccion.png' });
await page.locator('#cap-section').screenshot({ path: '/tmp/orden-subtitulos.png' });
await page.close();

// Sin tarjeta gráfica.
page = await open(false);
r = await row(page, 'asr-gpu');
check('sin tarjeta gráfica: interruptor visible, desactivado y con el motivo', r.disabled && r.na, JSON.stringify(r));
check('sin tarjeta gráfica: solo Kroko', await page.evaluate(() => window.__ip.settings.engine) === 'kroko');
r = await row(page, 'tr-gpu');
check('sin tarjeta gráfica: corrección de la traducción desactivada', r.disabled && r.na, JSON.stringify(r));
await page.click('#ws-side-toggle'); await page.waitForTimeout(300);
await page.locator('#asr-section').screenshot({ path: '/tmp/orden-sin-gpu.png' });
await page.close();

// Ayuda.
page = await browser.newPage({ viewport: { width: 900, height: 900 } });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:8127/ayuda.html');
check('ayuda: todo plegado al abrir', await page.evaluate(() => [...document.querySelectorAll('details.tema')].every((d) => !d.open)));
await page.screenshot({ path: '/tmp/orden-ayuda.png' });
await page.goto('http://127.0.0.1:8127/ayuda.html#tarjeta-grafica');
await page.waitForTimeout(200);
check('ayuda: el ancla de un aviso abre su tema', await page.evaluate(() => document.getElementById('tarjeta-grafica').open && !document.getElementById('descarga').open));
await page.fill('#buscar', 'vb-cable');
check('ayuda: el buscador filtra', await page.evaluate(() => { const v = [...document.querySelectorAll('details.tema')].filter((d) => !d.hidden).map((d) => d.id); return v.includes('audio') && !v.includes('traduccion'); }));
await page.fill('#buscar', 'xyzzy');
check('ayuda: sin resultados lo dice', await page.evaluate(() => !document.getElementById('vacio').hidden));
await page.fill('#buscar', '');
const anchors = ['live-captions', 'tarjeta-grafica', 'descarga', 'altavoces', 'error-transcripcion', 'ventana-flotante', 'otra-pestana', 'actualizaciones', 'traduccion', 'audio'];
check('ayuda: siguen todas las anclas de los avisos', await page.evaluate((a) => a.every((id) => document.getElementById(id)), anchors));
check('ningún error de JavaScript', errors.length === 0, errors.join(' | '));
console.log(`\n${ok}/${ok + bad} BIEN`);
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
