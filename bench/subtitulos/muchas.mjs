// Historial largo y equipo atrasado. Sin modelos.
//   1. Reglas (Node): saltar audio atrasado conserva lo escrito, señala el hueco y no mezcla idiomas.
//   2. index.html con 3 000 frases: solo se dibujan las últimas; las demás salen al subir, al buscar y con Ctrl+A.
// Uso: node bench/subtitulos/muchas.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from '../lc-hybrid/servidor.mjs';
import { DualStream, KrokoStream } from '../../js/kroko.js';
import { LiveTranslator } from '../../js/translate.js';
import { Slowdown } from '../../js/slowdown.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let fails = 0;
const check = (ok, msg) => { console.log(`${ok ? 'BIEN ' : 'FALLO'} ${msg}`); if (!ok) fails++; };

const toks = (text, t0) => text.split(' ').map((w, i) => ({ tok: ` ${w}`, t: t0 + i * 0.3, lp: -0.1 }));
{
  // Un modelo se salta un tramo mientras se habla en el otro idioma: vale lo que escribió el otro.
  const d = new DualStream();
  d.add('en', toks('the patient is here and', 0), 2);
  d.add('es', [], 1.28);
  d.endPhrase(1, 4);
  check(d.skip(1.28, 3.84, true, 'es') === false, 'lo que se salta solo el modelo del otro idioma no cuenta como audio perdido');
  d.add('es', [], 5); d.add('en', toks('we have to go', 2.2), 5);
  const [p] = d.ready();
  check(p.text === 'the patient is here and we have to go' && p.lang === 'en', `la frase queda completa: «${p.text}»`);
}
{
  // La memoria del modelo de español se le devuelve mientras se habla inglés; si la orden llega tarde, se ignora.
  const seen = [];
  const m = { ort: { Tensor: class { constructor(type, data) { this.data = data; } } }, stateShapes: [], T: 141, shift: 128, inputs: ['x', 's'], outputs: ['y', 's2'],
    encoder: { run: async (f) => { seen.push(f.s); return { y: { data: [], dims: [1, 0, 1] }, s2: `estado ${seen.length}` }; } } };
  const s = new KrokoStream(m); s.remember();
  s.accept(new Float32Array(16000 * 14));
  await s.decode(2); s.keep(2.56); // termina una frase en español: se guarda el estado 2
  await s.decode(2); s.recall(5.12); await s.decode(1);
  check(seen[4] === 'estado 2', `a tiempo, recupera la memoria: ${seen[4]}`);
  await s.decode(1); s.recall(6.4); await s.decode(1);
  check(seen[6] === 'estado 2', `un bloque tarde, también: ${seen[6]}`);
  await s.decode(2); s.recall(8.96); await s.decode(1);
  check(seen[9] === 'estado 9', `dos bloques tarde, sigue con lo que está oyendo: ${seen[9]}`);
  const d = new DualStream(); d.spoken.es = 3; d.until.en = 7.68; d.turns = 2;
  const o = d.memory({ parts: [{ lang: 'en', text: 'how would you rate it' }] });
  check(o && o.recall && o.at === 7.68, `la orden dice hasta dónde se había oído inglés: ${JSON.stringify(o)}`);
}
{
  // Una frase cortada a mitad de una palabra espera al bloque siguiente para no partirla entre dos líneas.
  const toks = (s, t) => s.split('|').map((tok, i) => ({ tok, t: t + i * 0.1, lp: -0.1 }));
  const mk = () => { const d = new DualStream(); d.add('en', [], 2.6); d.add('es', toks(' siempre| es| como| el| me|xi', 2), 2.6); d.endPhrase(1, 2.4); return d; };
  const d = mk();
  check(d.ready().length === 0, 'palabra a medias: la frase espera');
  d.add('en', [], 3.88); d.add('es', toks('ca|no| un| poco| del', 2.6), 3.88);
  check(d.ready()[0]?.text === 'siempre es como el mexicano', 'la palabra sale entera en su línea');
  const q = mk(); q.add('en', [], 3.88); q.add('es', [], 3.88);
  check(q.ready()[0]?.text === 'siempre es como el mexi', 'si no llega más, la frase se cierra igual');
  check(mk().ready(-Infinity)[0]?.text === 'siempre es como el mexi', 'al detener no se espera');
}
{
  // Si se juntan varias frases por traducir, primero la más reciente.
  const done = [], lines = [1, 2, 3, 4].map((n) => ({ id: n, t: n, lang: 'en', text: `phrase ${n}` }));
  const t = { lines, subscribe: () => () => {}, emit() {}, save() {} };
  const local = { translate: async (text) => { done.push(text.slice(-1)); await new Promise((r) => setTimeout(r, 20)); return text; } };
  const tr = new LiveTranslator(t, () => ({ translate: true, trEngine: 'local' }), {}, {}, local);
  for (const l of lines) tr.enqueue(l);
  await new Promise((r) => setTimeout(r, 300));
  check(done.join('') === '1432', `con traducciones en espera, la más reciente va primero y no se pierde ninguna: ${done.join(' ')}`);
}
{
  const d = new DualStream();
  d.add('en', toks('the patient is here and', 0), 2);
  d.add('en', toks('we have to go now', 4), 6);
  d.add('es', [], 2);
  d.skip(2, 4.5, true); // el modelo de español no escuchó de 2 a 4,5 s
  d.add('es', [], 6);
  d.endPhrase(1, 5.5);
  const [p] = d.ready();
  check(p.text === 'the patient is here and… to go now', `el hueco queda señalado y lo que solo oyó un modelo no se usa: «${p.text}»`);
  d.endPhrase(2, 9);
  check(!d.ready().length && d.ready(-Infinity).length === 1, 'al detener, las frases que faltan se cierran con lo que haya');
}
{
  const model = { T: 141, shift: 128, stateShapes: [], syms: [], ort: {} };
  const s = new KrokoStream(model);
  s.accept(new Float32Array(16000 * 1.5));
  check(!s.skipLate() && s.ready(), 'al día no se salta nada');
  s.accept(new Float32Array(16000 * 5));
  const g = s.skipLate();
  check(g.from === 0 && Math.abs(g.to - 3.84) < 1e-9 && s.ready() && s.behind < 1.28 && s.offset === 96, 'atrasado, sigue en el último bloque completo y con el mismo reloj');
}
{
  const s = new Slowdown(); s.cpu = 'critical';
  s.block('front', 400, 1.28); s.block('hidden', 1600, 1.28);
  check(s.text() === '', 'sin atascos no se muestra nada');
  s.skipped('hidden', 2.56, 1e12); s.skipped('hidden', 2.56, 1e12 + 5000); s.skipped('front', 1.28, 1e12 + 60000);
  check(s.stalls.length === 2 && /delante 0,31, oculta o minimizada 1,25/.test(s.text()) && /ventana oculta o minimizada, procesador del equipo al límite/.test(s.text()), 'los atascos se explican');
}

const PORT = 8131;
const server = await serve(ROOT, '/sin-modelos', '/sin-ort', PORT);
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript(() => {
  localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, introSeen: true, source: 'mic', view: 'docked', settingsVersion: 9, historyMode: 'auto' }));
  localStorage.setItem('ip.transcript.v1', JSON.stringify(Array.from({ length: 3000 }, (_, i) => ({ id: i + 1, t: Date.now() - (3000 - i) * 60000, lang: i % 2 ? 'es' : 'en', text: `Frase número ${i} de la llamada` }))));
});
await page.goto(`http://127.0.0.1:${PORT}/`);
await page.waitForFunction(() => window.__ip);
await page.evaluate(() => window.__ip.showWorkspace());
await page.waitForTimeout(500);
const state = () => page.evaluate(() => {
  const rows = [...document.querySelectorAll('#ws-captions .cap-line')], list = document.querySelector('#ws-captions .cap-lines');
  const nums = rows.map((r) => +/\d+/.exec(r.querySelector('.cap-text').textContent)[0]);
  const days = [...list.querySelectorAll('.cap-day')].map((d) => d.textContent);
  return { n: rows.length, first: nums[0], last: nums[nums.length - 1], sorted: nums.every((x, i) => !i || x === nums[i - 1] + 1), days: new Set(days).size === days.length && list.firstElementChild.className === 'cap-day' };
});
let s = await state();
check(s.n === 150 && s.last === 2999 && s.days, 'al abrir se dibujan las 150 últimas');
const read = await page.evaluate(async () => {
  const sc = document.querySelector('#ws-captions .cap-scroll'), row = document.querySelectorAll('#ws-captions .cap-line')[4];
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  sc.scrollTop = 300; const y = row.getBoundingClientRect().top; await frame(); await frame();
  return Math.abs(row.getBoundingClientRect().top - y);
});
s = await state();
check(s.n === 300 && s.sorted && s.days && read < 2, `al subir aparecen las anteriores, en orden y sin que se mueva lo que se lee (${read.toFixed(1)} px)`);
await page.evaluate(() => { const sc = document.querySelector('#ws-captions .cap-scroll'); sc.scrollTop = sc.scrollHeight; });
await page.waitForTimeout(100);
await page.evaluate(() => { for (let i = 3000; i < 3010; i++) window.__ip.transcript.add(`Frase número ${i} de la llamada`, 'en'); });
s = await state();
check(s.n < 200 && s.last === 3009 && s.sorted && s.days, `al seguir lo nuevo, las antiguas dejan de dibujarse (${s.n})`);
check(await page.evaluate(() => window.__ip.transcript.lines.length) === 3010, 'el historial las conserva todas');
await page.evaluate(() => { document.activeElement.blur(); });
await page.keyboard.press('Control+a');
s = await state();
check(s.n === 3010 && s.sorted && s.days && await page.evaluate(() => getSelection().toString().includes('Frase número 0 de la llamada')), 'Ctrl+A selecciona todo el historial');
await page.evaluate(() => { getSelection().removeAllRanges(); const sc = document.querySelector('#ws-captions .cap-scroll'); sc.scrollTop = sc.scrollHeight; });
await page.waitForTimeout(100);
await page.evaluate(() => window.__ip.transcript.add('Frase número 3010 de la llamada', 'en'));
check((await state()).n < 200, 'al quitar la selección se vuelve a las últimas');
await page.evaluate(() => { const i = document.querySelector('input[type="search"]'); i.value = 'numero 17 de'; i.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(600);
check(await page.evaluate(() => [...document.querySelectorAll('#ws-captions .cap-line')].filter((r) => !r.hidden).map((r) => r.querySelector('.cap-text').textContent).join()) === 'Frase número 17 de la llamada', 'la búsqueda encuentra frases que no estaban dibujadas');
await page.evaluate(() => { const i = document.querySelector('input[type="search"]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(600);
s = await state();
check(s.n === 150 && s.last === 3010, 'al borrar la búsqueda se vuelve a las últimas');
{
  // Página lenta (atiende 2 avisos por segundo): el efecto palabra a palabra no se queda atrás.
  await page.evaluate(() => {
    const later = window.setTimeout; window.setTimeout = (f, ms) => later(f, Math.max(500, ms || 0));
    window.__ip.transcript.setLive(Array.from({ length: 30 }, (_, i) => `palabra${i}`).join(' '), 'es');
  });
  await page.waitForTimeout(2300);
  const n = await page.evaluate(() => (document.querySelector('#ws-captions .cap-live').textContent.match(/palabra/g) || []).length);
  check(n === 30, `con la pantalla lenta, las palabras no se acumulan (${n} de 30 a los 2,3 s)`);
}
check(!errors.length, `sin errores de JavaScript ${errors.join(' | ')}`);
await browser.close(); server.close();
process.exit(fails ? 1 : 0);
