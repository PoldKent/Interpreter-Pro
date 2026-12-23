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
check(Math.abs(dur.audio - dur.pos) < 0.7 && s[0].secs - dur.audio > 2.5 && s[0].lines[1].offset <= dur.audio + 0.15, // MediaRecorder recorta unas centésimas al pausar y al cerrar
  'el audio no incluye la pausa y cada frase conserva su posición en él', JSON.stringify([dur, s]));
const status = (page) => page.locator('.ws-status').innerText();
check(!(await p.locator('#cover').isVisible()) && await seen(p) === 'Iniciar' && /Después\./.test(await p.locator('#hist-lines').innerText()) && await p.locator('#hist-copy').isVisible(), '«Finalizar» muestra el texto directamente, con «Copiar texto» e «Iniciar»', await seen(p));
check(await status(p) === 'Sesión finalizada. El texto y el audio quedan en el Registro.', 'la barra avisa de que la sesión finalizó', await status(p));
if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}-finalizada.png` });
await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await start(p); await p.waitForTimeout(300);
check(await p.locator('#ws-captions').isVisible() && !(await p.locator('#hist-lines').isVisible()), 'al iniciar otra sesión vuelven los subtítulos en vivo');
await say(p, 'Segunda llamada.'); await p.click('[data-action="finish"]'); await p.waitForTimeout(900);
await p.click('#hist-copy'); await p.waitForTimeout(200);
const copied = await p.evaluate(() => navigator.clipboard.readText());
check(copied === 'Segunda llamada.', '«Copiar texto» copia solo la sesión que terminó', copied);
await p.click('#hist-all'); await p.waitForTimeout(200);
check(await p.locator('#ws-captions').innerText().then((t) => /Después/.test(t) && /Segunda/.test(t)) && !(await p.locator('#hist-all').isVisible()), '«‹ Todo el texto» vuelve al texto completo');
await p.click('#ws-home');
check(await title(p) === 'Listo para escuchar' && !(await p.locator('#cover-show').isVisible()), 'la portada queda lista para otra sesión');
await p.evaluate(() => document.querySelector('#save-menu [data-value="auto"]').click());
await start(p); await p.click('[data-action="pause"]'); await p.click('[data-action="finish"]'); await p.waitForTimeout(300);
check(await status(p) === 'Sesión finalizada. No se detectó ninguna frase.', 'una sesión sin texto lo dice', await status(p));
await say(p, 'Tardía.'); await p.waitForTimeout(300);
check(await p.locator('#hist-lines').innerText().then((t) => /Tardía/.test(t) && !/Antes/.test(t)), 'la frase que llega después abre su registro');
check(await status(p) === 'Sesión finalizada. El texto queda en el Registro.', 'si la última frase llega después, el aviso se corrige', await status(p));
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
await f.hover('.float-wrap'); await f.click('#float-toggle'); await p.waitForTimeout(300);
check(!f.isClosed() && /Una frase/.test(await p.locator('#hist-lines').innerText()), 'al finalizar desde la ventana flotante, el texto aparece en la página');
await f.click('#float-toggle'); await p.waitForFunction(() => document.body.dataset.running === 'true');
check(await title(p) === 'Escuchando' && !(await p.locator('#ws-captions').isVisible()), 'al iniciar otra desde la flotante, los subtítulos están solo en ella');
await p.evaluate(() => window.__ip.transcript.setLive('texto en vivo', 'es'));
await p.click('#cover-show'); await p.waitForTimeout(400);
check(f.isClosed() && /texto en vivo/.test(await p.locator('#ws-captions').innerText()), '«Mostrar los subtítulos aquí» trae también el texto en vivo');
await p.context().close();

// Selector de idioma de la barra, con frases simuladas del motor.
p = await open({ view: 'docked', historyMode: 'auto', engine: 'kroko', asrRefine: false });
const pressed = (page) => page.evaluate(() => [...document.querySelectorAll('[data-choice="lang"]')].map((b) => b.querySelector('[aria-pressed="true"]').dataset.value).join());
const phrase = (page, id, before) => page.evaluate(([id, before]) => {
  const { engines, settings } = window.__ip, k = engines.kroko, out = [{ text: 'Buenos días.', lang: 'es' }, { text: 'Good morning.', lang: 'en' }];
  k.ends.set(id, { at: performance.now(), seconds: 2, lang: before || settings.lang });
  k.dual = { ready: () => [{ id, text: 'Buenos días. Good morning.', lang: 'es', parts: out }], pending: [] };
  const n = window.__ip.transcript.lines.length;
  k.deliver(); k.dual = null;
  return window.__ip.transcript.lines.slice(n).map((l) => l.text).join('|');
}, [id, before]);
check(await pressed(p) === 'auto,auto' && await p.locator('#bar-lang').isVisible(), 'el selector de idioma está en la barra desde la portada, con «Ambos»');
await start(p);
check(await phrase(p, 9001) === 'Buenos días.|Good morning.', '«Ambos» escribe los dos idiomas');
await p.evaluate(() => window.__ip.transcript.setLive('Good afternoon everyone', 'en'));
await p.click('#bar-lang [data-value="es"]');
check(await pressed(p) === 'es,es' && await p.evaluate(() => !window.__ip.transcript.live && document.body.dataset.running === 'true'), '«Español» en marcha: se aplica al momento, también en Ajustes, y quita el texto en vivo en inglés');
check(await phrase(p, 9002) === 'Buenos días.', '«Español» solo escribe el español');
check(await phrase(p, 9003, 'auto') === 'Buenos días.|Good morning.', 'una frase cerrada antes del cambio no se pierde');
await p.click('#bar-lang [data-value="en"]');
check(await phrase(p, 9004) === 'Good morning.', '«Inglés» solo escribe el inglés');
await p.click('#bar-lang [data-value="auto"]');
check(await phrase(p, 9005) === 'Buenos días.|Good morning.', 'volver a «Ambos» funciona sin reiniciar');
await p.context().close();

// Selector de idioma con el programa para Windows (Live Captions simuladas).
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 760 } });
  p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errors.push(String(e)));
  await p.addInitScript(() => {
    localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, introSeen: true, source: 'mic', settingsVersion: 9, view: 'docked', engine: 'kroko', asrRefine: false, lang: 'es' }));
    const fns = []; window.__lc = []; window.__send = (data) => fns.forEach((f) => f({ data }));
    window.chrome = window.chrome || {};
    window.chrome.webview = { addEventListener: (t, f) => { if (t === 'message') fns.push(f); }, postMessage: (m) => {
      if (m.type === 'lc-hello') setTimeout(() => window.__send({ type: 'lc-hello', version: '0.10.0', liveCaptions: true, oneLang: true }), 10);
      if (m.type === 'lc-start') { window.__lc.push(m.lang); setTimeout(() => window.__send({ type: 'lc-status', state: 'ready', detail: '' }), 10); }
    } };
  });
  await p.goto('http://127.0.0.1:8147/'); await p.waitForFunction(() => window.__ip);
  await p.evaluate(() => { window.__ip.asr.load = async () => {}; });
  await p.waitForTimeout(300); await start(p); await p.waitForTimeout(100);
  // El pitido del micrófono simulado puede cerrar la frase: su texto pasa entonces de «en vivo» a una línea pendiente.
  const lcLive = (lang, text) => p.evaluate(async ([lang, text]) => { window.__send({ type: 'lc', lang, text }); await new Promise((r) => setTimeout(r, 900)); window.__send({ type: 'lc', lang, text: text + ' más' }); await new Promise((r) => setTimeout(r, 200)); const t = window.__ip.transcript; return [...t.lines.map((l) => l.text), t.live ? t.live.text : ''].join(' '); }, [lang, text]);
  const one = await lcLive('es', 'hola buenas tardes');
  await p.click('#bar-lang [data-value="auto"]'); await p.waitForTimeout(100);
  await p.click('#bar-lang [data-value="en"]'); await p.waitForTimeout(100);
  const opened = await p.evaluate(() => window.__lc.join());
  const two = await lcLive('en', 'good afternoon');
  check(/buenas tardes/.test(one) && opened === 'es,auto' && /good afternoon/i.test(two), 'con Live Captions: se abre la del idioma que falta y no se repite si ya estaban las dos', JSON.stringify([one, opened, two]));
  await ctx.close();
}

// La barra cabe en los tamaños habituales, con las dos fuentes de audio.
for (const width of [1920, 1601, 1401, 1366, 1280, 1251, 1200, 1181, 1024, 861, 800, 761, 641, 390]) {
  p = await open({ view: 'docked', historyMode: 'manual' }, { width, height: 700 });
  await start(p); await p.evaluate(() => { document.body.dataset.source = 'both'; }); await p.waitForTimeout(150);
  const bad = await p.evaluate(() => { const r = [...document.querySelectorAll('.ws-bar button, .ws-bar summary, .ws-bar .meter')].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect()); return [...document.querySelectorAll('.ws-bar .meter')].some((x) => x.offsetParent && x.scrollWidth > x.clientWidth + 1) || r.some((x) => x.right > innerWidth + 1) || r.some((x, i) => r.some((y, j) => j > i && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1)); });
  check(!bad, `la barra cabe a ${width} px`);
  if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}-${width}.png` });
  await p.context().close();
}
check(!errors.length, 'sin errores de JavaScript', errors.join(' | '));
await browser.close(); server.close();
process.exit(fails ? 1 : 0);
