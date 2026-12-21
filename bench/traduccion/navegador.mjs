// Prueba de la traducción con DeepL (v1.6.0) en la aplicación real (index.html en Chromium), con un DeepL simulado
// en lugar del puente (supabase/functions/deepl). No necesita modelos ni internet. Comprueba:
//   1. Una frase cerrada se traduce sola (inglés -> español latinoamericano, español -> inglés de EE. UU.), con las
//      frases anteriores como contexto, y la franja de espera desaparece.
//   2. Si la frase se corrige (Whisper), se traduce de nuevo; si el texto no cambió, no se gasta otra llamada.
//   3. Los tres diseños (debajo, dos columnas, solo la traducción) y que la traducción se puede seleccionar.
//   4. Clave rechazada: aviso con «Revisar la clave» y enlace a ayuda.html#traduccion; sin franjas pendientes.
//   5. «Comprobar la clave» muestra los caracteres usados.
//   6. Ningún error de JavaScript.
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
const DICT = {
  'Good morning, this is Doctor Patel. How are you feeling today?': 'Buenos días, soy el doctor Patel. ¿Cómo se siente hoy?',
  'Me duele mucho el pecho desde anoche.': 'My chest has been hurting a lot since last night.',
  'Does the pain go down your left arm?': '¿El dolor le baja por el brazo izquierdo?',
  'Does the pain go down to your left arm?': '¿El dolor le baja hasta el brazo izquierdo?',
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const calls = [];
let reject = false;
await page.route('**/functions/v1/deepl', async (route) => {
  const req = route.request();
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
  const body = JSON.parse(req.postData() || '{}');
  calls.push({ key: req.headers()['x-deepl-key'], ...body });
  const h = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
  if (reject) return route.fulfill({ status: 403, headers: h, body: '{"message":"Wrong key"}' });
  if (body.op === 'usage') return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ character_count: 12345, character_limit: 500000 }) });
  await new Promise((r) => setTimeout(r, 250));
  return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ translations: body.text.map((t) => ({ text: DICT[t] || `[${body.target}] ${t}` })) }) });
});
await page.addInitScript(() => {
  if (!sessionStorage.getItem('init')) {
    sessionStorage.setItem('init', '1');
    localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, translate: true, deeplKey: 'clave-de-prueba:fx', settingsVersion: 8 }));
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

// 1. Frases cerradas
await page.evaluate(() => {
  const t = window.__ip.transcript;
  t.add('Good morning, this is Doctor Patel. How are you feeling today?', 'en');
  t.add('Me duele mucho el pecho desde anoche.', 'es');
  window.__p = t.addPending(1, 'Does the pain go down your left arm?', 'en');
});
await page.waitForTimeout(60);
const wait = await rowOf('Does the pain go down your left arm?');
ok('Franja de espera mientras llega la traducción', wait && /tr-wait/.test(wait.cls) && wait.vis, wait && wait.cls);
await page.waitForTimeout(900);
const a = await rowOf('Good morning, this is Doctor Patel. How are you feeling today?');
const b = await rowOf('Me duele mucho el pecho desde anoche.');
const c = await rowOf('Does the pain go down your left arm?');
ok('Inglés -> español', a && a.tr === DICT['Good morning, this is Doctor Patel. How are you feeling today?'] && a.vis && !/tr-wait/.test(a.cls), a && a.tr);
ok('Español -> inglés', b && b.tr === DICT['Me duele mucho el pecho desde anoche.'], b && b.tr);
ok('Frase pendiente (Kroko) traducida', c && c.tr === DICT['Does the pain go down your left arm?'], c && c.tr);
const c3 = calls.find((x) => x.text && x.text[0] === 'Does the pain go down your left arm?');
ok('Destino, origen y contexto', calls.find((x) => x.source === 'EN')?.target === 'ES-419' && calls.find((x) => x.source === 'ES')?.target === 'EN-US' && c3 && c3.context.includes('Me duele mucho') && c3.key === 'clave-de-prueba:fx', c3 && c3.context);

// 2. Corrección de Whisper
const before = calls.length;
await page.evaluate(() => window.__ip.transcript.resolve(window.__p, 'Does the pain go down to your left arm?', 'en'));
await page.waitForTimeout(80);
const stale = await rowOf('Does the pain go down to your left arm?');
ok('Traducción anterior atenuada mientras se traduce la corrección', stale && /tr-stale/.test(stale.cls), stale && stale.cls);
await page.waitForTimeout(700);
const c2 = await rowOf('Does the pain go down to your left arm?');
ok('La corrección se traduce de nuevo', c2 && c2.tr === DICT['Does the pain go down to your left arm?'] && calls.length === before + 1, c2 && c2.tr);
const n0 = calls.length;
await page.evaluate(() => { const t = window.__ip.transcript; const l = t.lines[t.lines.length - 1]; t.revise(l, l.text, 'en'); });
await page.waitForTimeout(500);
ok('Sin llamada si el texto no cambió', calls.length === n0);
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

// 5. Comprobar la clave
await page.evaluate(() => window.__ip.showWorkspace());
await page.evaluate(() => document.getElementById('deepl-check').click());
await page.waitForTimeout(400);
const st = await page.textContent('#deepl-status');
ok('Comprobar la clave', /12\.345 de 500\.000/.test(st), st);

// 4. Clave rechazada
reject = true;
await page.evaluate(() => { window.__ip.transcript.add('Are you allergic to any medication?', 'en'); });
await page.waitForTimeout(700);
const note = await page.evaluate(() => { const n = [...document.querySelectorAll('[data-note]')].find((x) => !x.hidden); return n ? { text: n.textContent, help: n.querySelector('a') && n.querySelector('a').getAttribute('href') } : null; });
ok('Aviso de clave rechazada con solución', note && /no aceptó la clave/.test(note.text) && /Revisar la clave/.test(note.text) && note.help === 'ayuda.html#traduccion', note && note.text);
const pend = await page.evaluate(() => document.querySelectorAll('#ws-captions .tr-wait').length);
ok('Sin franjas pendientes tras el rechazo', pend === 0, String(pend));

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
