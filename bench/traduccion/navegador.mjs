// Prueba de la traducción de cada frase (v1.7.0) en la aplicación real (index.html en Chromium), con el traductor
// libre y sin conexión (Firefox Translations, vendor/bergamot). No necesita internet. Comprueba:
//   1. Una frase cerrada se traduce sola (inglés -> español, español -> inglés) y la franja de espera desaparece.
//   2. Si la frase se corrige (Whisper), se traduce de nuevo; si el texto no cambió, no se traduce otra vez.
//   3. Los tres diseños (debajo, dos columnas, solo la traducción) y que la traducción se puede seleccionar.
//   4. Estado del traductor en Ajustes y que la opción de DeepL no aparece.
//   5. La traducción se guarda en el historial; ningún error de JavaScript.
// Uso: node bench/traduccion/navegador.mjs [carpeta para capturas]

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = process.argv[2] || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' });
  fs.createReadStream(f).pipe(res);
}).listen(8124);

const results = [];
const ok = (name, pass, detail = '') => { results.push(pass); console.log(`${pass ? 'BIEN ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`); };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => {
  if (!sessionStorage.getItem('init')) {
    sessionStorage.setItem('init', '1');
    localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, translate: true, settingsVersion: 8 }));
    localStorage.removeItem('ip.transcript.v1');
  }
});
await page.goto('http://127.0.0.1:8124/?pruebas');
await page.waitForFunction(() => window.__ip && window.__ip.transcript);
await page.evaluate(() => window.__ip.showWorkspace());
await page.waitForTimeout(300);

const rowOf = (text) => page.evaluate((text) => {
  const r = [...document.querySelectorAll('#ws-captions .cap-line')].find((x) => x.querySelector('.cap-text').textContent === text);
  if (!r) return null;
  const tr = r.querySelector('.cap-tr');
  return { cls: r.className, tr: tr.textContent, vis: getComputedStyle(tr).display !== 'none' };
}, text);

// Cuenta las traducciones que hace el motor local.
await page.evaluate(() => { window.__trn = 0; const L = window.__ip.translator.local; const f = L.translate.bind(L); L.translate = (...a) => { window.__trn++; return f(...a); }; });
// 1. Frases cerradas
await page.evaluate(() => {
  const t = window.__ip.transcript;
  t.add('Good morning, this is Doctor Patel. How are you feeling today?', 'en');
  t.add('Me duele mucho el pecho desde anoche.', 'es');
  window.__p = t.addPending(1, 'Does the pain go down your left arm?', 'en');
});
await page.waitForTimeout(30);
const wait = await rowOf('Does the pain go down your left arm?');
ok('Franja de espera mientras llega la traducción', wait && /tr-wait/.test(wait.cls) && wait.vis, wait && wait.cls);
await page.waitForFunction(() => document.querySelectorAll('#ws-captions .cap-line.has-tr').length >= 3, null, { timeout: 60000 });
const a = await rowOf('Good morning, this is Doctor Patel. How are you feeling today?');
const b = await rowOf('Me duele mucho el pecho desde anoche.');
const c = await rowOf('Does the pain go down your left arm?');
ok('Inglés -> español', a && /buenos días/i.test(a.tr) && a.vis && !/tr-wait/.test(a.cls), a && a.tr);
ok('Español -> inglés', b && /chest/i.test(b.tr), b && b.tr);
ok('Frase pendiente (Kroko) traducida', c && /brazo/i.test(c.tr), c && c.tr);
const st0 = await page.textContent('#tr-status');
ok('Estado del traductor en Ajustes', /Traductor listo/.test(st0), st0);
ok('Sin opción de DeepL en Ajustes', !(await page.$('#deepl-key')) && !/DeepL/.test(await page.textContent('#tr-section')));

// 2. Corrección de Whisper
const before = await page.evaluate(() => window.__trn);
await page.evaluate(() => window.__ip.transcript.resolve(window.__p, 'Does the pain go down to your left arm?', 'en'));
await page.waitForTimeout(30);
const stale = await rowOf('Does the pain go down to your left arm?');
ok('Traducción anterior atenuada mientras se traduce la corrección', stale && /tr-stale|has-tr/.test(stale.cls), stale && stale.cls);
await page.waitForTimeout(600);
const c2 = await rowOf('Does the pain go down to your left arm?');
ok('La corrección se traduce de nuevo', c2 && /brazo/i.test(c2.tr) && !/tr-stale|tr-wait/.test(c2.cls) && (await page.evaluate(() => window.__trn)) === before + 1, c2 && c2.tr);
const n0 = await page.evaluate(() => window.__trn);
await page.evaluate(() => { const t = window.__ip.transcript; const l = t.lines[t.lines.length - 1]; t.revise(l, l.text, 'en'); });
await page.waitForTimeout(400);
ok('Sin traducir otra vez si el texto no cambió', (await page.evaluate(() => window.__trn)) === n0);
await page.evaluate(() => window.__ip.transcript.setLive('And did you take any medication', 'en', true));

// 3. Diseños
for (const v of ['below', 'cols', 'only']) {
  await page.click(`[data-choice="trView"] button[data-value="${v}"]`);
  await page.waitForTimeout(150);
  const info = await page.evaluate(() => {
    const r = document.querySelector('#ws-captions .cap-line.has-tr');
    const tr = r.querySelector('.cap-tr').getBoundingClientRect(), tx = r.querySelector('.cap-text').getBoundingClientRect();
    return { root: document.querySelector('#ws-captions').className, trTop: tr.top, txTop: tx.top, trLeft: tr.left, txLeft: tx.left, trFont: parseFloat(getComputedStyle(r.querySelector('.cap-tr')).fontSize), txFont: parseFloat(getComputedStyle(r.querySelector('.cap-text')).fontSize) };
  });
  const pass = v === 'below' ? info.trTop > info.txTop && info.trFont < info.txFont
    : v === 'cols' ? info.trLeft > info.txLeft + 100 && Math.abs(info.trTop - info.txTop) < 20
    : info.trTop < info.txTop && info.trFont > info.txFont;
  ok(`Diseño ${v}`, pass, JSON.stringify(info));
  if (SHOTS) await page.locator('#ws-captions').screenshot({ path: path.join(SHOTS, `traduccion-${v}.png`) });
}
const selText = await page.evaluate(() => {
  const tr = document.querySelector('#ws-captions .cap-line.has-tr .cap-tr');
  const r = document.createRange(); r.selectNodeContents(tr);
  getSelection().removeAllRanges(); getSelection().addRange(r);
  const s = getSelection().toString(); getSelection().removeAllRanges(); return s;
});
ok('La traducción se puede seleccionar', selText.length > 10, selText);
await page.click('[data-choice="trView"] button[data-value="below"]');

// Guardado: la traducción se conserva al recargar y no quedan esperas.
await page.waitForTimeout(400);
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ip.transcript.v1') || '[]'));
ok('La traducción se guarda en el historial', saved.some((l) => l.tr && l.trSrc) && !saved.some((l) => 'trWait' in l));

ok('Ningún error de JavaScript', errors.length === 0, errors.join(' | '));
await browser.close();
server.close();
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} bien`);
process.exit(fails ? 1 : 0);
