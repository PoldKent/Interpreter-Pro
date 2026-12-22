// Prueba de «Inglés y español» (v1.14.0) en la aplicación real (index.html en Chromium): juntos, en dos columnas y en
// dos ventanas flotantes, con y sin traducción, en el navegador y con el programa para Windows simulado.
// Uso: node bench/subtitulos/idiomas.mjs   (capturas en /tmp/idiomas-*.png)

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
  const f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8131);

let ok = 0, bad = 0;
const check = (name, cond, extra = '') => { if (cond) ok++; else bad++; console.log(`${cond ? 'BIEN ' : 'FALLO'} ${name}${extra ? ' — ' + extra : ''}`); };
const errors = [];
const browser = await chromium.launch();

async function open({ program = null, set = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(([program, set]) => {
    if (window.opener || location.href === 'about:blank') return;
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, introSeen: true, settingsVersion: 9, ...set }));
    }
    delete window.documentPictureInPicture;
    window.__sent = [];
    if (program) {
      const subs = [];
      window.chrome = window.chrome || {};
      window.__fromProgram = (m) => subs.forEach((f) => f({ data: m }));
      window.chrome.webview = {
        addEventListener: (_, f) => subs.push(f),
        postMessage: (m) => {
          m = typeof m === 'string' ? JSON.parse(m) : m;
          window.__sent.push(m);
          if (m.type === 'lc-hello') setTimeout(() => window.__fromProgram({ type: 'lc-hello', version: program.version, liveCaptions: true, loopback: true, floating: true, outputs: true, oneLang: true, twoFloats: !!program.two }), 10);
        },
      };
    }
  }, [program, set]);
  await page.goto('http://127.0.0.1:8131/');
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    const t = window.__ip.transcript;
    t.add('Good afternoon, how may I help you today?', 'en');
    t.add('Necesito cambiar la fecha de mi cita.', 'es');
  });
  return { ctx, page };
}
// Clic real de la persona (con activación) sobre una opción de los ajustes.
const tap = async (page, key, v) => { await page.locator(`#settings-body [data-choice="${key}"] [data-value="${v}"]`).click(); await page.waitForTimeout(400); };
const vis = (p, box = '#float-captions') => p.evaluate((box) => [...document.querySelectorAll(`${box} .cap-text, ${box} .cap-tr, ${box} .cap-live`)].filter((e) => e.offsetParent && e.textContent.trim().length > 1).map((e) => e.textContent.trim()), box);
const named = (ctx, re) => ctx.pages().find((p) => p.__t && re.test(p.__t));
const titles = async (ctx) => { for (const p of ctx.pages()) p.__t = await p.title().catch(() => ''); };

// 1. Columnas en la ventana principal
{
  const { ctx, page } = await open();
  await page.evaluate(() => window.__ip.showWorkspace());
  await tap(page, 'langView', 'cols');
  const pos = () => page.evaluate(() => {
    const b = document.querySelector('#ws-captions .cap-scroll').getBoundingClientRect(); const mid = b.left + b.width / 2;
    return [...document.querySelectorAll('#ws-captions .cap-line')].map((l) => { const s = l.querySelector('.cap-src').getBoundingClientRect(); const tr = l.querySelector('.cap-tr'); const t = tr && tr.offsetParent ? tr.getBoundingClientRect() : null;
      return { lang: l.dataset.lang, side: s.left >= mid - 2 ? 'der' : 'izq', tr: t ? (t.left >= mid - 2 ? 'der' : 'izq') : '' }; });
  });
  let p = await pos();
  check('columnas: el inglés a la izquierda y el español a la derecha', p[0].side === 'izq' && p[1].side === 'der', JSON.stringify(p));
  await page.evaluate(() => { const i = document.querySelector('[data-setting="translate"]'); i.checked = true; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.evaluate(() => { for (const [i, tr] of [[0, 'Buenas tardes, ¿en qué puedo ayudarle hoy?'], [1, 'I need to change the date of my appointment.']]) { const t = window.__ip.transcript; t.lines[i].tr = tr; t.lines[i].trWait = false; t.emit({ type: 'tr', line: t.lines[i] }); } window.__ip.transcript.setLive('Of course, let me check', 'en'); });
  await page.waitForTimeout(900);
  await tap(page, 'langView', 'one'); await tap(page, 'langView', 'cols');
  p = await pos();
  check('columnas con traducción: cada traducción en la columna de su idioma', p[0].tr === 'der' && p[1].tr === 'izq', JSON.stringify(p));
  await page.screenshot({ path: '/tmp/idiomas-columnas.png' });
  await tap(page, 'lang', 'es');
  check('con un solo idioma elegido la opción se oculta y todo va junto', await page.evaluate(() => document.querySelector('[data-when-auto]').hidden && !document.querySelector('#ws-captions').classList.contains('cap-lv-cols')));
  await ctx.close();
}

// 2. Dos ventanas en el programa para Windows
{
  const { ctx, page } = await open({ program: { version: '0.10.0', two: true } });
  await page.evaluate(() => window.__ip.showWorkspace());
  await tap(page, 'langView', 'windows');
  // Chromium exige un clic por ventana; el programa abre las dos (AreDefaultPopupsAllowed no aplica a NewWindowRequested).
  if (await page.evaluate(() => !window.__ip.floatingEs)) {
    await titles(ctx);
    const f0 = named(ctx, /^Subtítulos · /);
    const both = await vis(f0);
    check('mientras falta la segunda, la primera muestra los dos idiomas', both.length === 2, both.join(' | '));
    await f0.locator('#float-second').click();
    await page.waitForTimeout(400);
  }
  await titles(ctx);
  const en = named(ctx, /^Subtítulos · /), es = named(ctx, /español/);
  check('se abren dos ventanas', !!en && !!es, ctx.pages().map((p) => p.__t).join(' | '));
  const a = await vis(en), b = await vis(es);
  check('la primera muestra solo inglés', a.length === 1 && /afternoon/.test(a[0]), a.join(' | '));
  check('la segunda muestra solo español', b.length === 1 && /cita/.test(b[0]), b.join(' | '));
  await en.setViewportSize({ width: 640, height: 220 }); await es.setViewportSize({ width: 640, height: 220 });
  await page.evaluate(() => { const t = window.__ip.transcript; t.setLive('Un momento, por favor', 'es'); });
  await page.waitForTimeout(900);
  check('el texto en vivo aparece solo en su idioma', (await vis(es)).some((x) => /momento/.test(x)) && !(await vis(en)).some((x) => /momento/.test(x)));
  await en.screenshot({ path: '/tmp/idiomas-ventana-en.png' }); await es.screenshot({ path: '/tmp/idiomas-ventana-es.png' });
  await es.evaluate(() => document.querySelector('.float-bar').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })));
  check('al arrastrar la segunda, el programa sabe cuál es', await page.evaluate(() => window.__sent.some((m) => m.type === 'float-drag' && m.win === 'es')));
  await page.evaluate(() => window.__ip.transcript.add('Gracias por su ayuda.', 'es'));
  check('una frase nueva llega a su ventana', (await vis(es)).some((x) => /Gracias/.test(x)) && !(await vis(en)).some((x) => /Gracias/.test(x)));
  await page.evaluate(() => window.__fromProgram({ type: 'float-closed', win: 'es' }));
  await page.waitForTimeout(200);
  check('al cerrar la segunda, la primera pasa a dos columnas', await page.evaluate(() => !!window.__ip.floating && !window.__ip.floatingEs) && (await vis(en)).length >= 3);
  await en.locator('#float-second').click(); await page.waitForTimeout(300);
  check('se puede volver a abrir', await page.evaluate(() => !!window.__ip.floatingEs) && (await vis(en)).length === 1);
  await en.locator('#float-dock').click(); await page.waitForTimeout(400);
  check('«Acoplar» cierra las dos ventanas', ctx.pages().length === 1, String(ctx.pages().length));
  await ctx.close();
}

// 3. Programa anterior: «Juntos» y una sola ventana siguen igual
{
  const { ctx, page } = await open({ program: { version: '0.9.0' }, set: { view: 'floating' } });
  await page.evaluate(() => window.__ip.showWorkspace());
  await page.locator('#ws-undock').click(); await page.waitForTimeout(400);
  await titles(ctx);
  const f = named(ctx, /^Subtítulos · /);
  check('«Juntos»: una sola ventana con todo y sin el botón de la segunda', ctx.pages().length === 2 && (await vis(f)).length === 2 && !(await f.locator('#float-second').isVisible()));
  await ctx.close();
}
// 4. Navegador: ventana siempre visible (simulada con una emergente) y la segunda bloqueada hasta otro clic
{
  const { ctx, page } = await open({ set: { view: 'floating', langView: 'windows', floatCompact: true } });
  await page.evaluate(() => {
    const real = window.open.bind(window);
    window.documentPictureInPicture = { requestWindow: async () => { const w = real('', 'pip', 'popup=yes,width=720,height=260'); return w; } };
    window.__block = true;
    window.open = (...a) => (window.__block ? null : real(...a));
    window.__ip.showWorkspace();
  });
  await page.locator('#ws-undock').click(); await page.waitForTimeout(400);
  await titles(ctx);
  const f = named(ctx, /^Subtítulos · /);
  check('navegador: con la segunda bloqueada, la primera muestra dos columnas y el botón queda a la vista', (await vis(f)).length === 2
    && await f.evaluate(() => getComputedStyle(document.querySelector('.float-bar')).opacity === '1' && !document.querySelector('#float-second').hidden && !!document.querySelector('.float-cols')));
  const btn = page.getByRole('button', { name: 'Abrir la ventana en español' });
  check('y el aviso de la ventana principal ofrece abrirla', await btn.isVisible());
  await f.setViewportSize({ width: 720, height: 260 });
  await f.screenshot({ path: '/tmp/idiomas-navegador.png' });
  await page.evaluate(() => { window.__block = false; });
  await btn.click(); await page.waitForTimeout(400);
  await titles(ctx);
  check('un clic abre la segunda', !!named(ctx, /español/) && (await vis(f)).length === 1 && !(await btn.isVisible()));
  await ctx.close();
}
check('sin errores de JavaScript', !errors.length, errors.join(' | '));
console.log(`${ok} bien, ${bad} mal`);
await browser.close(); server.close(); process.exit(bad ? 1 : 0);
