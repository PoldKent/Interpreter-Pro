// Prueba de la traducción rápida con el traductor de Chrome y de la corrección con la tarjeta gráfica (v1.8.0), en la
// aplicación real (index.html en Chromium). El traductor de Chrome, WebGPU y Qwen3 4B se simulan: el worker
// js/mt-llm-worker.js se sustituye por uno falso que responde al instante. Comprueba:
//   1. «Automático» usa el traductor de Chrome cuando está descargado, y la fila de la tarjeta gráfica aparece.
//   2. Inglés -> español: Qwen revisa la traducción rápida (recibe el borrador) y la sustituye en el subtítulo.
//   3. Español -> inglés: Qwen traduce directamente (sin borrador), con las frases anteriores como contexto.
//   4. Una respuesta que no es una traducción se descarta y queda la traducción rápida.
//   5. «Firefox Translations» usa Firefox aunque Chrome esté disponible.
//   6. Al desactivar la corrección no se corrige nada más; ningún error de JavaScript.
// Uso: node bench/traduccion/correccion.mjs

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm' };
const FAKE_WORKER = `
self.onmessage = (ev) => {
  const m = ev.data;
  self.jobs = self.jobs || [];
  if (m.type === 'load') { self.postMessage({ type: 'tick', text: 'descargando 50 % de 2800 MB' }); setTimeout(() => self.postMessage({ type: 'ready' }), 50); return; }
  if (m.type !== 'tr') return;
  let text;
  if (m.s.text.includes('NO-TRADUCIR')) text = "I'm sorry, but I can't help with that request at all.";
  else if (m.draft !== undefined) text = 'REVISADO ' + m.draft.replace(/^\\[chrome-en\\] /, '');
  else text = 'QWEN ' + m.s.text + (m.ctx ? ' [ctx ' + m.ctx.split('\\n').length + ']' : '');
  setTimeout(() => self.postMessage({ type: 'out', n: m.n, text }), 30);
};`;
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const head = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
  if (u.endsWith('/js/mt-llm-worker.js')) { res.writeHead(200, { ...head, 'Content-Type': 'text/javascript' }); res.end(FAKE_WORKER); return; }
  const f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { ...head, 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8125);

const results = [];
const ok = (name, pass, detail = '') => { results.push(pass); console.log(`${pass ? 'BIEN ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`); };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => {
  if (!sessionStorage.getItem('init')) {
    sessionStorage.setItem('init', '1');
    localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, translate: true, trEngine: 'local', settingsVersion: 8 }));
    localStorage.removeItem('ip.transcript.v1');
  }
  window.Translator = {
    availability: async () => 'available',
    create: async ({ sourceLanguage }) => ({ translate: async (t) => `[chrome-${sourceLanguage}] ${t}` }),
  };
  const adapter = { features: new Set(['shader-f16']), info: { vendor: 'prueba', architecture: 'falsa' }, limits: {}, isFallbackAdapter: false };
  Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => adapter }, configurable: true });
});
await page.goto('http://127.0.0.1:8125/');
await page.waitForFunction(() => window.__ip && window.__ip.transcript);
await page.evaluate(() => window.__ip.showWorkspace());
await page.waitForTimeout(3600);

const st = await page.evaluate(() => ({ eng: window.__ip.settings.trEngine, info: document.getElementById('tr-base-info').textContent, gpu: !document.getElementById('tr-gpu').hidden, chromeBtn: !document.querySelector('[data-choice="trEngine"] [data-value="chrome"]').hidden }));
ok('Ajuste antiguo «local» pasa a «Automático»', st.eng === 'auto', st.eng);
ok('Automático usa el traductor de Chrome', /Chrome/.test(st.info), st.info);
ok('Opción «Traductor de Chrome» visible en Chrome', st.chromeBtn);
ok('Fila «Mejorar la traducción con la tarjeta gráfica» visible', st.gpu);

const lineTr = (text) => page.evaluate((text) => { const l = window.__ip.transcript.lines.find((x) => x.text === text); return l ? { tr: l.tr || '', fix: !!l.trFix } : null; }, text);
const waitTr = (text, re, ms = 5000) => page.waitForFunction(([text, re]) => { const l = window.__ip.transcript.lines.find((x) => x.text === text); return l && new RegExp(re).test(l.tr || ''); }, [text, re], { timeout: ms }).then(() => true, () => false);

const EN = 'Good morning, this is Doctor Patel. How are you feeling today?';
const ES = 'Me duele mucho el pecho desde anoche, doctora.';
await page.evaluate(([en, es]) => { const t = window.__ip.transcript; t.add(en, 'en'); t.add(es, 'es'); }, [EN, ES]);
ok('Traducción rápida con Chrome', await waitTr(EN, '^\\[chrome-en\\]|^REVISADO'), (await lineTr(EN)).tr);
ok('Inglés -> español: Qwen revisa el borrador', await waitTr(EN, '^REVISADO Good morning'), JSON.stringify(await lineTr(EN)));
ok('Español -> inglés: Qwen traduce con contexto', await waitTr(ES, '^QWEN Me duele.*\\[ctx 1\\]'), JSON.stringify(await lineTr(ES)));
const shown = await page.evaluate((en) => [...document.querySelectorAll('#ws-captions .cap-line')].find((r) => r.querySelector('.cap-text').textContent === en)?.querySelector('.cap-tr').textContent, EN);
ok('El subtítulo muestra la corrección', /^REVISADO/.test(shown || ''), shown);
const status = await page.evaluate(() => document.getElementById('tr-refine-status').textContent);
ok('Estado de la corrección en Ajustes', /activa/.test(status), status);

const BAD = 'Please NO-TRADUCIR this sentence about the appointment tomorrow.';
await page.evaluate((b) => window.__ip.transcript.add(b, 'en'), BAD);
await page.waitForTimeout(1200);
const bad = await lineTr(BAD);
ok('Respuesta que no es traducción: queda la rápida', /^\[chrome-en\]/.test(bad.tr) && !bad.fix, JSON.stringify(bad));

await page.evaluate(() => { const b = document.querySelector('[data-choice="trEngine"] [data-value="local"]'); b.click(); });
await page.waitForTimeout(400);
const FF = 'The nurse will come in and show you how to check your blood sugar.';
await page.evaluate((f) => window.__ip.transcript.add(f, 'en'), FF);
const ffOk = await page.waitForFunction((f) => { const l = window.__ip.transcript.lines.find((x) => x.text === f); return l && l.tr && !/^\[chrome/.test(l.tr); }, FF, { timeout: 30000 }).then(() => true, () => false);
ok('«Firefox Translations» usa Firefox', ffOk, (await lineTr(FF))?.tr);

await page.evaluate(() => { const i = document.querySelector('[data-setting="trRefine"]'); i.checked = false; i.dispatchEvent(new Event('input', { bubbles: true })); });
const OFF = 'Your next appointment with me will be in two weeks from today.';
await page.evaluate((f) => window.__ip.transcript.add(f, 'en'), OFF);
await page.waitForFunction((f) => { const l = window.__ip.transcript.lines.find((x) => x.text === f); return l && l.tr; }, OFF, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(800);
const off = await lineTr(OFF);
ok('Sin corrección al desactivarla', off && off.tr && !off.fix && !/^REVISADO/.test(off.tr), JSON.stringify(off));
ok('Ningún error de JavaScript', errors.length === 0, errors.join(' | '));

await browser.close();
server.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} bien`);
process.exit(results.every(Boolean) ? 0 : 1);
