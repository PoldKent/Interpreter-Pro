// Prueba de los ajustes detallados de los subtítulos (v1.9.0) en la aplicación real (index.html en Chromium):
// vista previa, tamaño exacto, tipo de letra, grosor, espacio entre líneas, colores personalizados, opacidad,
// contenido (texto en vivo, etiquetas, hora, tamaño de la traducción), restablecer y que todo se guarde.
// Uso: node bench/subtitulos/ajustes.mjs   (capturas en /tmp/subtitulos-*.png)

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
}).listen(8126);

let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { if (cond) ok++; else bad++; console.log(`${cond ? 'BIEN ' : 'FALLO'} ${name}${extra ? ' — ' + extra : ''}`); };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript(() => {
  if (!sessionStorage.getItem('seeded')) {
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, settingsVersion: 9 }));
  }
});
await page.goto('http://127.0.0.1:8126/');
await page.waitForTimeout(800);
await page.click('#ws-side-toggle');
await page.waitForTimeout(300);
const pv = () => page.evaluate(() => {
  const r = document.getElementById('cap-preview'); const st = r.style; const cs = getComputedStyle(r.querySelector('.cap-text'));
  const tr = r.querySelector('.cap-tr');
  return { size: st.getPropertyValue('--cap-size'), font: st.getPropertyValue('--cap-font'), weight: cs.fontWeight, line: st.getPropertyValue('--cap-line'),
    fg: cs.color, bg: getComputedStyle(r).backgroundColor, live: !r.querySelector('.cap-live').hidden, tags: getComputedStyle(r.querySelector('.cap-tag')).display,
    time: getComputedStyle(r.querySelector('.cap-time')).display, tr: getComputedStyle(tr).display, trSize: getComputedStyle(tr).fontSize, px: cs.fontSize, s: { ...window.__ip.settings } };
});
const setRange = (sel, v) => page.evaluate(([sel, v]) => { const e = document.querySelector(sel); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, [sel, v]);
const clickVal = (key, v) => page.evaluate(([key, v]) => [...document.querySelectorAll(`#settings-body [data-choice="${key}"] [data-value]`)].find((b) => b.dataset.value === v).click(), [key, v]);
const pairHidden = () => page.evaluate(() => document.querySelector('[data-when-theme="custom"]').hidden);
let p = await pv();
check('vista previa con los valores predeterminados', p.size === '28px' && p.px === '28px' && p.live && p.tr === 'none', JSON.stringify({ size: p.size, live: p.live, tr: p.tr }));
check('una sola copia de los interruptores de contenido (ya no están en Avanzadas)', await page.evaluate(() => document.querySelectorAll('[data-setting="live"]').length === 1 && !document.querySelector('.advanced [data-setting="showTimes"]')));
await clickVal('fontSize', '48'); p = await pv();
check('tamaño 48 con el botón', p.size === '48px' && await page.evaluate(() => document.querySelector('input[data-setting="fontSize"]').value === '48'));
await setRange('#settings-body input[data-setting="fontSize"]', 40); p = await pv();
check('tamaño exacto 40 px con la barra', p.s.fontSize === 40 && p.px === '40px' && await page.evaluate(() => document.querySelector('[data-out="fontSize"]').textContent === '40' && !document.querySelector('[data-choice="fontSize"] [aria-pressed="true"]')));
await clickVal('fontFamily', 'Georgia, "Times New Roman", serif'); p = await pv();
check('tipo de letra con serifa', /Georgia/.test(p.font) && p.s.fontFamily.startsWith('Georgia'));
await clickVal('bold', 'true'); p = await pv();
check('negrita', p.weight === '600' && p.s.bold === true);
await setRange('#settings-body input[data-setting="lineHeight"]', 1.8); p = await pv();
check('espacio entre líneas 1,8', p.line === '1.8' && p.s.lineHeight === 1.8);
check('colores personalizados ocultos al principio', await pairHidden());
await clickVal('theme', 'yellow'); p = await pv();
check('amarillo sobre negro', p.fg === 'rgb(255, 216, 77)' && await page.evaluate(() => document.querySelector('[data-setting="textColor"]').value === '#ffd84d'));
await clickVal('theme', 'custom');
check('«Personalizados» muestra los colores', !(await pairHidden()));
await page.evaluate(() => { const e = document.querySelector('[data-setting="textColor"]'); e.value = '#00ff88'; e.dispatchEvent(new Event('input', { bubbles: true })); });
p = await pv();
check('color del texto personalizado', p.fg === 'rgb(0, 255, 136)' && p.s.theme === 'custom');
await clickVal('theme', 'dark');
await page.evaluate(() => { const e = document.querySelector('[data-setting="bgColor"]'); e.value = '#203040'; e.dispatchEvent(new Event('input', { bubbles: true })); });
p = await pv();
check('cambiar un color pasa a «Personalizados»', p.s.theme === 'custom' && !(await pairHidden()) && await page.evaluate(() => document.querySelector('[data-choice="theme"] [data-value="custom"]').getAttribute('aria-pressed') === 'true'));
await setRange('#settings-body input[data-setting="bgOpacity"]', 50); p = await pv();
check('opacidad del fondo 50 %', p.bg === 'rgba(32, 48, 64, 0.5)', p.bg);
await page.evaluate(() => { for (const k of ['live', 'showLangTags', 'showTimes']) document.querySelector(`[data-setting="${k}"]`).click(); });
p = await pv();
check('sin texto en vivo ni etiqueta, con hora', !p.live && p.tags === 'none' && p.time !== 'none', JSON.stringify({ live: p.live, tags: p.tags, time: p.time }));
const trRow = () => page.evaluate(() => document.querySelector('[data-setting="trScale"]').closest('[data-when-translate]').hidden);
check('tamaño de la traducción oculto sin traducción', await trRow());
await page.evaluate(() => document.querySelector('[data-setting="translate"]').click());
await page.waitForTimeout(200);
await setRange('#settings-body input[data-setting="trScale"]', 60); p = await pv();
check('traducción visible en la vista previa, al 60 %', !(await trRow()) && p.tr === 'block' && Math.abs(parseFloat(p.trSize) - 24) < 0.6, p.trSize);
await page.locator('#cap-section').screenshot({ path: '/tmp/subtitulos-personalizado.png' });
await page.reload(); await page.waitForTimeout(800);
p = await pv();
check('se conserva al recargar', p.s.fontSize === 40 && p.s.bold && p.s.theme === 'custom' && p.s.bgOpacity === 50 && p.s.trScale === 60 && !p.s.live && p.size === '40px');
const real = await page.evaluate(() => { const r = document.querySelector('.cap:not(.cap-preview)'); return r && r.style.getPropertyValue('--cap-size'); });
check('los subtítulos reales usan el mismo tamaño', real === '40px', String(real));
await page.click('#ws-side-toggle'); await page.waitForTimeout(300);
await page.evaluate(() => { document.getElementById('cap-more').open = true; });
await page.click('#cap-reset'); p = await pv();
check('restablecer el aspecto', p.s.fontSize === 28 && !p.s.bold && p.s.theme === 'dark' && p.s.textColor === '#ffffff' && p.s.bgOpacity === 88 && !p.s.live && p.s.showLangTags && !p.s.showTimes && p.s.trScale === 78 && p.size === '28px' && (await pairHidden()) && p.s.translate === true);
await page.locator('#cap-section').screenshot({ path: '/tmp/subtitulos-predeterminado.png' });
await page.evaluate(() => { document.getElementById('settings-dlg').close(); window.__ip.showWorkspace(); });
await page.waitForTimeout(400);
const side = await page.evaluate(() => { const s = document.querySelector('#ws-side #cap-section'); return !!s && s.getBoundingClientRect().width; });
check('la sección también está en el panel lateral', !!side, String(side));
if (side) await page.locator('#ws-side #cap-section').screenshot({ path: '/tmp/subtitulos-panel.png' });
check('ningún error de JavaScript', errors.length === 0, errors.join(' | '));
console.log(`\n${ok}/${ok + bad} BIEN`);
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
