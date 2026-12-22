// Mandos de la sesión y portada (index.html en Chromium, sin modelos): Iniciar, Pausar, Reanudar y Finalizar, la barra
// superior y la página con la ventana flotante abierta. Uso: node bench/subtitulos/sesion.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from '../lc-hybrid/servidor.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const server = await serve(ROOT, '/sin-modelos', '/sin-ort', 8147);
const browser = await chromium.launch({ args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
let fails = 0;
const errors = [];
const check = (ok, msg, extra = '') => { console.log(`${ok ? 'BIEN ' : 'FALLO'} ${msg}${ok ? '' : ` ${extra}`}`); if (!ok) fails++; };
async function open(over, size = { width: 1200, height: 760 }) {
  const ctx = await browser.newContext({ viewport: size });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(String(e)));
  // Sin Document PiP, la ventana flotante es una ventana convencional que Playwright puede ver.
  await page.addInitScript((o) => {
    delete window.documentPictureInPicture;
    if (!localStorage.getItem('ip.settings.v1')) localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, introSeen: true, source: 'mic', settingsVersion: 9, ...o }));
  }, over);
  await page.goto('http://127.0.0.1:8147/');
  await page.waitForFunction(() => window.__ip);
  await page.evaluate(() => { window.__ip.asr.load = async () => {}; });
  return page;
}
const seen = (page) => page.evaluate(() => [...document.querySelectorAll('[data-action]')].filter((b) => b.offsetParent).map((b) => b.textContent.trim()).join());
const title = (page) => page.locator('#home-title').innerText();
const start = async (page) => { await page.locator('[data-action="start"]:visible').click(); await page.waitForFunction(() => document.body.dataset.running === 'true'); };
const say = (page, t) => page.evaluate((x) => { window.__ip.transcript.add(x, 'es'); }, t);
const sessions = (page) => page.evaluate(async () => (await (await import('/js/sessions.js')).listSessions()).map((s) => ({ text: s.kind === 'text', secs: (s.end - s.start) / 1000, pauses: s.pauses || [], bytes: s.bytes, lines: s.lines.map((l) => ({ text: l.text, offset: l.offset })) })));
const samples = (page) => page.evaluate(() => window.__ip.segmenter.total + window.__ip.segmenter.pending.length);

// Subtítulos en esta ventana, con audio.
let p = await open({ view: 'docked', historyMode: 'manual' });
check(await seen(p) === 'Iniciar' && await title(p) === 'Listo para escuchar', 'portada lista: un solo botón, «Iniciar»', await seen(p));
await start(p);
check(await seen(p) === 'Pausar,Finalizar', 'en marcha: «Pausar» y «Finalizar», sin «Iniciar»', await seen(p));
await p.waitForTimeout(1200); await say(p, 'Antes.');
await p.click('[data-action="pause"]'); await p.waitForTimeout(300);
const a = await samples(p);
await p.waitForTimeout(3000);
check(await samples(p) === a && await p.evaluate(() => window.__ip.recording.rec.state === 'paused' && window.__ip.capture.ctx.state === 'suspended' && window.__ip.capture.streams.every((s) => s.getAudioTracks().every((t) => !t.enabled))), 'en pausa no llega ni se graba audio');
check(await seen(p) === 'Reanudar,Finalizar' && await p.locator('.ws-status').innerText() === 'En pausa', 'en pausa: «Reanudar» y «Finalizar»', await seen(p));
await p.evaluate(() => window.__ip.capture.wake()); // volver a la pestaña no debe reanudar la escucha
await p.waitForTimeout(200);
check(await samples(p) === a, 'volver a la pestaña no reanuda la escucha');
await p.click('[data-action="pause"]'); await p.waitForTimeout(1200);
check(await samples(p) > a + 8000, '«Reanudar» vuelve a escuchar');
await say(p, 'Después.');
await p.click('[data-action="finish"]'); await p.waitForTimeout(900);
let s = await sessions(p);
const dur = await p.evaluate(async () => { // duración real del audio guardado
  const m = await import('/js/sessions.js'); const [x] = await m.listSessions();
  const buf = await new AudioContext().decodeAudioData(await (await m.getAudio(x)).arrayBuffer());
  return { audio: buf.duration, pos: m.audioPos(x, x.end) };
});
check(s.length === 1 && s[0].lines.map((l) => l.text).join() === 'Antes.,Después.' && s[0].bytes > 0, 'la pausa no parte el registro');
check(Math.abs(dur.audio - dur.pos) < 0.7 && s[0].secs - dur.audio > 2.5 && s[0].lines[1].offset <= dur.audio, 'el audio no incluye la pausa y cada frase conserva su posición en él', JSON.stringify([dur, s]));
check(await title(p) === 'Sesión finalizada' && await seen(p) === 'Iniciar' && await p.locator('#cover-show').innerText() === 'Ver el texto', '«Finalizar» vuelve a la portada, con el texto a un clic');
await p.click('#cover-show');
check(await p.locator('#ws-captions').innerText().then((t) => /Después\./.test(t)), '«Ver el texto» lo muestra');
await p.evaluate(() => document.querySelector('#save-menu [data-value="auto"]').click());
await start(p); await p.click('[data-action="pause"]'); await p.click('[data-action="finish"]'); await p.waitForTimeout(300);
await start(p); await p.waitForTimeout(500); const b1 = await samples(p); await p.waitForTimeout(500);
check(await samples(p) > b1 && await seen(p) === 'Pausar,Finalizar', 'finalizar en pausa y volver a iniciar funciona');
await p.context().close();

// Ventana flotante.
p = await open({ view: 'docked', historyMode: 'auto' });
await p.click('#ws-undock');
check(await p.locator('#ws-undock').getAttribute('aria-pressed') === 'true' && /ventana flotante/.test(await p.locator('#home-text').innerText()), 'en la portada, «Ventana flotante» solo elige dónde aparecerán');
const [f] = await Promise.all([p.waitForEvent('popup'), start(p)]);
await p.waitForTimeout(300);
await say(p, 'Una frase.'); await p.evaluate(() => window.__ip.transcript.setLive('texto en vivo', 'es')); await p.waitForTimeout(700);
check(await title(p) === 'Escuchando' && !(await p.locator('#ws-captions').isVisible()) && /texto en vivo/.test(await f.locator('.cap-live').innerText()), 'los subtítulos están solo en la ventana flotante');
await p.click('#ws-recs'); await p.waitForTimeout(200);
check(/Una frase/.test(await p.locator('#ws-captions').innerText()) && !/texto en vivo/.test(await p.locator('#ws-captions').innerText()), '«Registro» muestra las frases terminadas, sin repetir el texto en vivo');
await p.click('#ws-recs');
check(await title(p) === 'Escuchando' && await p.locator('#cover').isVisible(), '«Registro» otra vez vuelve al estado de la sesión');
await f.hover('.float-wrap'); // en la ventana discreta la barra aparece al pasar el ratón
await f.click('#float-pause');
check(await title(p) === 'En pausa' && await f.locator('#float-pause').innerText() === 'Reanudar', 'se puede pausar desde la ventana flotante');
await f.click('#float-pause');
await p.click('#cover-show'); await p.waitForTimeout(400);
check(f.isClosed() && /texto en vivo/.test(await p.locator('#ws-captions').innerText()), '«Mostrar los subtítulos aquí» trae también el texto en vivo');
await p.context().close();

// La barra cabe en los tamaños habituales, con las dos fuentes de audio.
for (const width of [1920, 1366, 1200, 1024, 800, 390]) {
  p = await open({ view: 'docked', historyMode: 'auto' }, { width, height: 700 });
  await start(p); await p.evaluate(() => { document.body.dataset.source = 'both'; }); await p.waitForTimeout(150);
  const bad = await p.evaluate(() => { const r = [...document.querySelectorAll('.ws-bar button, .ws-bar summary, .ws-bar .meter')].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect()); return [...document.querySelectorAll('.ws-bar .meter')].some((x) => x.offsetParent && x.scrollWidth > x.clientWidth + 1) || r.some((x) => x.right > innerWidth + 1) || r.some((x, i) => r.some((y, j) => j > i && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1)); });
  check(!bad, `la barra cabe a ${width} px`);
  if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}-${width}.png` });
  await p.context().close();
}
check(!errors.length, 'sin errores de JavaScript', errors.join(' | '));
await browser.close(); server.close();
process.exit(fails ? 1 : 0);
