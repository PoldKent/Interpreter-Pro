// Interfaz en inglés (index.html, prueba.html y help.html en Chromium, sin modelos): el selector, que no quede ningún
// texto en español a la vista y que el español siga siendo el predeterminado.
// Uso: node bench/interfaz/navegador.mjs   (FOTO=/ruta/prefijo guarda capturas)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from '../lc-hybrid/servidor.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL0 = 'http://127.0.0.1:8153/';
const server = await serve(ROOT, '/sin-modelos', '/sin-ort', 8153);
const browser = await chromium.launch({ args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
let fails = 0;
const errors = [];
const check = (ok, msg, extra = '') => { console.log(`${ok ? 'BIEN ' : 'FALLO'} ${msg}${ok ? '' : ` ${extra}`}`); if (!ok) fails++; };
const DONE = { onboarded: true, introSeen: true, source: 'mic', settingsVersion: 9, view: 'docked' };
async function open(settings, lang, { size = { width: 1200, height: 760 }, url = '', locale = 'en-US' } = {}) {
  const ctx = await browser.newContext({ viewport: size, locale, deviceScaleFactor: process.env.FOTO ? 2 : 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(([s, l]) => {
    delete window.documentPictureInPicture;
    if (s && !localStorage.getItem('ip.settings.v1')) localStorage.setItem('ip.settings.v1', JSON.stringify(s));
    if (l && !localStorage.getItem('ip.ui.lang')) localStorage.setItem('ip.ui.lang', l);
  }, [settings, lang]);
  await page.goto(URL0 + url);
  if (!url || url[0] === '?') await ready(page);
  return page;
}
async function ready(page) {
  await page.waitForFunction(() => window.__ip && !document.documentElement.classList.contains('ui-wait'));
  await page.evaluate(() => { window.__ip.asr.load = async () => {}; });
}
const shot = async (page, name) => { if (process.env.FOTO) await page.screenshot({ path: `${process.env.FOTO}-${name}.png` }); };
// Textos en español de la página (también los ocultos). Fuera: lo que se dijo y lo marcado con translate="no".
const spanish = (page) => page.evaluate(async () => {
  const { pageTexts } = await import('/js/i18n.js');
  const SAMPLES = /^(Buenas tardes, ¿en qué puedo|Necesito cambiar la fecha|Sí, el doce de marzo|Desde hace tres días)/;
  const ES = /[áéíóúñ¿¡«»]|\b(el|la|los|las|del|que|para|con|una|sin|se|en|por|su|está|este|esta|cada|más|y|o)\b/;
  const out = new Set();
  for (const t of pageTexts(document.documentElement)) if (ES.test(t.key.replace(/“datos”/g, '')) && !SAMPLES.test(t.key)) out.add(t.key);
  return [...out];
});
const clean = async (page, where) => { const s = await spanish(page); check(!s.length, `${where}: sin textos en español`, JSON.stringify(s)); };
const start = async (page) => { await page.locator('[data-action="start"]:visible').click(); await page.waitForFunction(() => document.body.dataset.running === 'true'); };

// Primera visita: en español aunque el navegador esté en inglés, y el selector está a la vista.
let p = await open(null, null, { url: '?inicio' });
check(await p.evaluate(() => document.documentElement.lang) === 'es' && await p.locator('[data-ui-lang="es"]').first().getAttribute('aria-pressed') === 'true', 'el español es el predeterminado');
check(await p.locator('#boot [data-ui-lang="en"]').isVisible(), 'pantalla de inicio: «English» a la vista');
await Promise.all([p.waitForEvent('load'), p.locator('#boot [data-ui-lang="en"]').click()]);
await ready(p);
check(await p.evaluate(() => document.documentElement.lang) === 'en' && await p.locator('[data-ui-lang="en"]').first().getAttribute('aria-pressed') === 'true', 'al pulsar «English» la página pasa al inglés');
await p.waitForTimeout(1500);
check(await p.locator('#boot').isVisible(), 'la pantalla de inicio sigue a la vista');
await clean(p, 'pantalla de inicio'); await shot(p, 'inicio');
await p.reload(); await ready(p);
check(await p.evaluate(() => document.documentElement.lang) === 'en', 'el idioma se recuerda');
await p.context().close();

// Portada, ajustes y guías.
p = await open(DONE, 'en');
await p.waitForTimeout(500);
check(await p.locator('#home-title').innerText() === 'Ready to listen' && await p.locator('[data-action="start"]:visible').innerText() === 'Start', 'portada en inglés', await p.locator('#home-title').innerText());
check(await p.locator('#cover [data-ui-lang="en"]').isVisible(), 'portada: selector a la vista');
check(await p.locator('a[href*="ayuda.html"]').count() === 0 && await p.locator('a[href*="help.html"]').count() > 0, 'los enlaces llevan a la ayuda en inglés');
await clean(p, 'portada y ajustes'); await shot(p, 'portada');
await p.evaluate(() => document.querySelector('#open-intro').click());
const next = p.locator('#intro-dlg [data-intro-next]');
for (let i = 0; i < 8; i++) { await clean(p, `primeros pasos ${i + 1}`); if (i === 2) await shot(p, 'guia'); if (!/Next/.test(await next.innerText())) break; await next.click(); }
await p.evaluate(() => { document.querySelector('#intro-dlg').close(); });
for (let i = 0; i < 4; i++) { await p.evaluate((n) => window.__ip.openCable(n), i); await p.waitForTimeout(i === 3 ? 500 : 50); await clean(p, `guía de VB-Cable ${i + 1}`); }
await p.evaluate(() => { document.querySelector('#cable-dlg').close(); });
await p.click('#ws-side-toggle'); await p.waitForTimeout(400);
await clean(p, 'ajustes abiertos'); await shot(p, 'ajustes');
await p.locator('.set-sec-more').scrollIntoViewIfNeeded(); await shot(p, 'ajustes-idioma');
await p.evaluate(() => { document.querySelector('#settings-dlg').close(); });

// En un teléfono, el selector cabe en la pantalla de inicio y en la portada.
{
  const m = await open(null, 'en', { url: '?inicio', size: { width: 360, height: 740 } });
  const fits = (sel) => m.locator(sel).evaluate((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; });
  await m.waitForTimeout(500);
  check(await fits('#boot .ui-lang'), 'teléfono: el selector cabe en la pantalla de inicio'); await shot(m, 'telefono-inicio');
  await m.evaluate(() => { document.querySelector('#boot').remove(); document.body.dataset.boot = 'false'; });
  check(await fits('#cover .ui-lang'), 'teléfono: el selector cabe en la portada'); await shot(m, 'telefono-portada');
  await m.context().close();
}

// Durante la sesión: avisos, barra, registro. Cambiar de idioma no recarga ni la corta.
await start(p);
await p.evaluate(() => { window.__ip.transcript.add('Good morning.', 'en'); window.__ip.transcript.add('Hola.', 'es'); });
await p.waitForTimeout(600);
check((await p.locator('[data-action]:visible').allInnerTexts()).join() === 'Pause,End', 'en marcha: «Pause» y «End»', (await p.locator('[data-action]:visible').allInnerTexts()).join());
await shot(p, 'sesion');
const over = (page) => page.evaluate(() => { const b = document.querySelector('.ws-bar'); return Math.max(b.scrollWidth - b.clientWidth, document.documentElement.scrollWidth - innerWidth); });
check(await over(p) <= 1, 'la barra superior cabe en 1200 px', String(await over(p)));
for (const w of [1000, 820, 390]) { await p.setViewportSize({ width: w, height: 760 }); await p.waitForTimeout(150); check(await over(p) <= 1, `la barra superior cabe en ${w} px`, String(await over(p))); if (w === 390) await shot(p, 'telefono'); }
await p.setViewportSize({ width: 1200, height: 760 });
await p.evaluate(() => { window.__mark = 1; document.querySelector('[data-ui-lang="es"]').click(); });
await p.waitForTimeout(300);
check(await p.evaluate(() => window.__mark === 1 && document.body.dataset.running === 'true'), 'cambiar el idioma en marcha no recarga ni corta la sesión');
await p.evaluate(() => document.querySelector('[data-ui-lang="en"]').click());
await p.waitForTimeout(100);
check(await p.locator('[data-note]:visible').count() === 0, 'al volver a elegir el mismo idioma se quita el aviso');
await p.evaluate(() => { for (const e of document.querySelectorAll('[data-note] *')) if (/^La aplicación pasará/.test(e.textContent) && !e.children.length) e.textContent = ''; });
await p.locator('[data-action="pause"]:visible').click(); await p.waitForTimeout(200);
check(await p.locator('.ws-status').innerText() === 'Paused', 'en pausa: «Paused»', await p.locator('.ws-status').innerText());
await p.locator('[data-action="finish"]:visible').click(); await p.waitForTimeout(900);
check(/^Session ended\./.test(await p.locator('.ws-status').innerText()), 'al finalizar, el aviso sale en inglés', await p.locator('.ws-status').innerText());
await p.evaluate(() => document.querySelectorAll('#hist-lines *').forEach((e) => { if (e.childNodes.length === 1 && e.textContent === 'Hola.') e.remove(); }));
await clean(p, 'registro'); await shot(p, 'registro');
await p.context().close();

// Guía para compartir el sonido del equipo.
p = await open({ ...DONE, source: 'system', sysDeviceId: 'display' }, 'en');
await p.locator('[data-action="start"]:visible').click(); await p.waitForTimeout(600);
check(await p.locator('#guide-share').isVisible(), 'guía para compartir el sonido a la vista');
await clean(p, 'guía para compartir el sonido'); await shot(p, 'compartir');
await p.context().close();

// Página de pruebas y ayuda.
p = await open(DONE, 'en', { url: 'prueba.html' });
await p.waitForTimeout(1200);
await clean(p, 'página de pruebas'); await shot(p, 'pruebas');
await p.context().close();
p = await open(DONE, 'en', { url: 'help.html#descarga' });
check(await p.locator('#descarga').evaluate((d) => d.open), 'help.html abre el tema del ancla');
await p.evaluate(() => { document.querySelector('#otro-idioma').remove(); });
await clean(p, 'ayuda'); await shot(p, 'ayuda');
await p.context().close();

check(!errors.length, 'sin errores en la página', errors.join(' | '));
await browser.close(); server.close();
console.log(fails ? `\n${fails} fallos` : '\nTodo bien');
process.exit(fails ? 1 : 0);
