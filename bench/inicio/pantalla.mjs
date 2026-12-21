// Prueba de la pantalla de inicio (v1.10.0) en la aplicación real (index.html en Chromium), con los modelos Kroko
// servidos en local y con la descarga ralentizada para ver el progreso:
//   1. Primera visita: la pantalla aparece, comprueba el equipo, muestra el progreso de Kroko (MB y %), los primeros
//      pasos abiertos y el programa para Windows (con el navegador de Windows); el botón se activa al terminar.
//   2. Los primeros pasos: 5 páginas con dibujos (4 fuera de Windows) y el enlace de descarga del programa.
//   3. Tras continuar, «Empezar» escucha al momento (Kroko ya está cargado).
//   4. Segunda visita: la pantalla se cierra sola, sin esperar al botón.
//   5. «Instrucciones» y «Programa para Windows» en el pie de la portada; ningún error de JavaScript.
// Uso: MODELS=<carpeta con los modelos Kroko> ORT=<onnxruntime-web/dist> node bench/inicio/pantalla.mjs
// (capturas en /tmp/inicio-*.png)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { REFERENCIA } from '../../js/bench-ref.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = process.env.MODELS, ORT = process.env.ORT;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT.'); process.exit(2); }
const PORT = 8127;
let slow = true; // descarga lenta (~25 MB/s) en la primera visita
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let file;
  if (url.pathname.startsWith('/__ort/')) file = path.join(ORT, url.pathname.slice(7));
  else if (url.pathname.startsWith('/__hf/')) file = path.join(MODELS, url.pathname.slice(6).replace('/resolve/main', ''));
  else file = path.join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  const ext = path.extname(file);
  const head = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'no-store' };
  if (ext === '.js' || ext === '.mjs') {
    const body = fs.readFileSync(file, 'utf8')
      .replaceAll('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/', `http://127.0.0.1:${PORT}/__ort/`)
      .replace(/https:\/\/huggingface\.co\/csukuangfj\//g, `http://127.0.0.1:${PORT}/__hf/`);
    res.writeHead(200, head); res.end(body); return;
  }
  head['Content-Length'] = fs.statSync(file).size;
  res.writeHead(200, head);
  const stream = fs.createReadStream(file, { highWaterMark: 1 << 20 });
  res.on('close', () => stream.destroy());
  if (!(slow && url.pathname.startsWith('/__hf/'))) { stream.pipe(res); return; }
  stream.on('data', (c) => { stream.pause(); res.write(c); setTimeout(() => stream.resume(), 40); });
  stream.on('end', () => res.end());
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { if (cond) ok++; else bad++; console.log(`${cond ? 'BIEN ' : 'FALLO'} ${name}${extra ? ' — ' + extra : ''}`); };
const WIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path.join(ROOT, REFERENCIA.archivo)}`] });
const ctx = await browser.newContext({ userAgent: WIN_UA, viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => {
  if (!localStorage.getItem('ip.settings.v1')) localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: 'mic', settingsVersion: 9 }));
});
const URL0 = `http://127.0.0.1:${PORT}/?inicio`;
await page.goto(URL0);
const bootOn = () => page.evaluate(() => document.body.dataset.boot === 'true' && getComputedStyle(document.getElementById('boot')).display !== 'none');
check('primera visita: la pantalla de inicio aparece', await bootOn());
await page.waitForFunction(() => /MB de/.test(document.querySelector('[data-row="kroko"] .bl-size')?.textContent || ''), null, { timeout: 30000 });
const st = await page.evaluate(() => ({
  rows: [...document.querySelectorAll('#boot-list li')].map((l) => `${l.dataset.row}:${l.dataset.st}`),
  pct: document.getElementById('boot-pct').textContent, size: document.querySelector('[data-row="kroko"] .bl-size').textContent,
  go: document.getElementById('boot-go').disabled, intro: document.getElementById('boot-intro').open, program: !document.getElementById('boot-program').hidden,
  href: document.getElementById('boot-program-dl').href,
}));
check('comprueba el equipo y descarga Kroko con progreso', st.rows.join() === 'equipo:ok,kroko:run' && /MB de 2\d\d MB/.test(st.size), `${st.rows} · ${st.size} · ${st.pct}`);
check('botón desactivado mientras se prepara', st.go);
check('primeros pasos abiertos la primera vez', st.intro);
check('programa para Windows con descarga directa del ZIP', st.program && /releases\/latest\/download\/InterpreterPro-Windows\.zip$/.test(st.href), st.href);
await page.screenshot({ path: '/tmp/inicio-1-descargando.png', fullPage: false });
const pages = await page.evaluate(() => document.querySelectorAll('#boot-intro [data-intro-page]').length);
check('cinco pasos en Windows', pages === 5, String(pages));
for (let i = 0; i < pages; i++) {
  await page.evaluate((i) => document.querySelector(`#boot-intro [data-intro-page="${i}"]`).click(), i);
  const el = page.locator('#boot-intro');
  await el.screenshot({ path: `/tmp/inicio-paso-${i + 1}.png` });
}
check('el último paso enlaza el programa', await page.evaluate(() => !!document.querySelector('#boot-intro-body a.dl-btn[href*="InterpreterPro-Windows.zip"]')));
await page.waitForFunction(() => !document.getElementById('boot-go').disabled, null, { timeout: 120000 });
const done = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#boot-list li')].map((l) => `${l.dataset.row}:${l.dataset.st}`).join(), pct: document.getElementById('boot-pct').textContent, label: document.getElementById('boot-go').textContent, title: document.getElementById('boot-title').textContent }));
check('todo listo: 100 % y botón para empezar', done.rows === 'equipo:ok,kroko:ok' && done.pct === '100 %' && /Empezar a usar/.test(done.label), JSON.stringify(done));
await page.evaluate(() => { document.getElementById('boot-intro').open = false; document.getElementById('boot').scrollTop = 0; });
await page.screenshot({ path: '/tmp/inicio-2-listo.png' });
check('sigue abierta hasta pulsar el botón (primera visita)', await (async () => { await page.waitForTimeout(1200); return bootOn(); })());
await page.click('#boot-go');
await page.waitForTimeout(500);
check('al continuar se ve la portada', !(await bootOn()) && await page.isVisible('#cover .start-btn'));
const t0 = Date.now();
await page.click('#cover .start-btn');
await page.waitForFunction(() => document.body.dataset.running === 'true', null, { timeout: 20000 });
const ms = Date.now() - t0;
check('Empezar escucha al momento (modelo ya cargado)', ms < 3000, `${ms} ms`);
await page.evaluate(() => window.__ip.stop());

// Segunda visita: se cierra sola.
slow = false;
await page.reload();
check('segunda visita: aparece mientras carga', await bootOn());
await page.waitForFunction(() => document.body.dataset.boot === 'false', null, { timeout: 30000 }).catch(() => {});
check('segunda visita: se cierra sola', !(await bootOn()));

// Pie de la portada.
await page.click('#open-intro');
await page.waitForTimeout(200);
check('«Instrucciones» abre los primeros pasos', await page.evaluate(() => document.getElementById('intro-dlg').open && !!document.querySelector('#intro-body [aria-current="step"]')));
await page.screenshot({ path: '/tmp/inicio-3-instrucciones.png' });
await page.evaluate(() => document.getElementById('intro-dlg').close());
await page.click('#open-program');
await page.waitForTimeout(200);
check('«Programa para Windows» abre su paso', await page.evaluate(() => document.querySelector('#intro-body [aria-current="step"] span').textContent === 'Programa para Windows'));
await page.screenshot({ path: '/tmp/inicio-4-programa.png' });

// Teléfono: sin programa para Windows y con tres pasos.
const phone = await browser.newContext({ ...require('playwright').devices['Pixel 7'] });
const pp = await phone.newPage();
pp.on('pageerror', (e) => errors.push('teléfono: ' + e));
await pp.goto(URL0);
await pp.waitForTimeout(800);
const ph = await pp.evaluate(() => ({ program: !document.getElementById('boot-program').hidden, steps: document.querySelectorAll('#boot-intro [data-intro-page]').length }));
check('teléfono: sin programa para Windows, tres pasos', !ph.program && ph.steps === 3, JSON.stringify(ph));
await pp.screenshot({ path: '/tmp/inicio-5-telefono.png' });

check('ningún error de JavaScript', !errors.length, errors.slice(0, 3).join(' | '));
console.log(`\n${ok} bien, ${bad} mal`);
await browser.close();
server.close();
process.exit(bad ? 1 : 0);
