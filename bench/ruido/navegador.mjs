// Reducción de ruido en el sonido del equipo (js/audio.js, opción denoiseSys), en Chromium:
//  1. Captura en directo con un micrófono falso usado como «sonido del equipo»: comprueba que el filtro se pone
//     en el micrófono y en el sonido del equipo a la vez (un filtro por fuente) y que sigue llegando audio.
//  2. La casilla nueva de la portada aparece con «Sonido del equipo» y se guarda.
//  3. prueba.html con la prueba estándar: sin música, y con música (o ruido rosa) de fondo a dos volúmenes, con y
//     sin «Reducir el ruido y la música de fondo antes de transcribir». Imprime el error de cada variante.
//
// Uso: MODELS=<carpeta con los modelos Kroko> ORT=<onnxruntime-web/dist> FONDO=<carpeta de musica.mjs> \
//      node bench/ruido/navegador.mjs [variantes separadas por comas, p. ej. "limpio,media,media+rnn"]
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from '../lc-hybrid/servidor.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { MODELS, ORT, FONDO } = process.env;
if (!MODELS || !ORT || !FONDO) { console.error('Faltan MODELS, ORT y FONDO.'); process.exit(2); }
const server = await serve(ROOT, MODELS, ORT);
const BASE = 'http://127.0.0.1:8123/';
const browser = await chromium.launch({
  args: ['--no-proxy-server', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path.join(ROOT, 'audio/referencia-prueba.wav')}`],
});
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'FALLO') + ' ' + msg); if (!ok) fails++; };

// 1. Captura en directo.
{
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'prueba.html');
  const r = await page.evaluate(async () => {
    const { AudioCapture } = await import('/js/audio.js');
    await navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => s.getTracks().forEach((t) => t.stop()));
    const dev = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
    const out = {};
    for (const [name, source, opts] of [
      ['ambos', 'both', { denoise: true, denoiseSys: true }],
      ['sistema-limpio', 'system', { denoiseSys: true }],
      ['sistema-sin', 'system', { denoiseSys: false }],
    ]) {
      let n = 0, e = 0;
      const cap = new AudioCapture((x) => { n += x.length; for (const v of x) e += v * v; });
      cap.prime(opts.denoise || opts.denoiseSys);
      await cap.start(source, '', dev.deviceId, opts);
      await new Promise((res) => setTimeout(res, 4000));
      out[name] = { mic: !!cap.denoised, sys: !!cap.sysDenoised, nodes: (cap.nsNodes || []).length, seconds: n / 16000, rms: Math.sqrt(e / Math.max(1, n)) };
      cap.stop();
      out[name].closed = !cap.nsCtx && !(cap.nsNodes || []).length;
    }
    // Limpieza de un audio ya grabado (prueba de precisión): debe devolver sonido, más bajo que la mezcla con ruido.
    const { denoiseSamples } = await import('/js/audio.js');
    const x = new Float32Array(16000 * 5);
    let seed = 3;
    for (let i = 0; i < x.length; i++) { seed = (seed * 1103515245 + 12345) % 2147483648; x[i] = 0.1 * (seed / 2147483648 - 0.5); }
    const y = await denoiseSamples(x);
    const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
    out.offline = { len: y.length === x.length, rmsIn: rms(x), rmsOut: rms(y.subarray(16000)) };
    return out;
  });
  console.log('Captura en directo:', JSON.stringify(r));
  check(r.offline.len && r.offline.rmsOut > 0 && r.offline.rmsOut < r.offline.rmsIn * 0.8, `prueba: el ruido blanco baja de ${r.offline.rmsIn.toFixed(4)} a ${r.offline.rmsOut.toFixed(4)}`);
  check(r.ambos.mic && r.ambos.sys && r.ambos.nodes === 2, 'micrófono y sonido del equipo con un filtro cada uno');
  check(r['sistema-limpio'].sys && r['sistema-limpio'].nodes === 1, 'solo sonido del equipo, con filtro');
  check(!r['sistema-sin'].sys && r['sistema-sin'].nodes === 0, 'sonido del equipo sin filtro si la opción está apagada');
  for (const k of ['ambos', 'sistema-limpio', 'sistema-sin']) check(r[k].seconds > 3 && r[k].rms > 0.001 && r[k].closed, `${k}: llega audio (${r[k].seconds.toFixed(1)} s, nivel ${r[k].rms.toFixed(3)}) y se libera al detener`);
  check(!errors.length, 'sin errores de JavaScript: ' + errors.slice(0, 3).join(' | '));
  await page.close();
}

// 2. Portada: la casilla aparece con «Sonido del equipo» y se guarda.
{
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'index.html');
  await page.waitForTimeout(1500);
  const box = page.locator('input[data-setting="denoiseSys"]');
  const label = box.locator('xpath=..');
  await page.evaluate(() => document.querySelector('[data-choice="source"] [data-value="mic"]').click());
  const hiddenMic = await label.evaluate((el) => el.hidden);
  await page.evaluate(() => document.querySelector('[data-choice="source"] [data-value="system"]').click());
  const hiddenSys = await label.evaluate((el) => el.hidden);
  const before = await box.isChecked();
  await box.evaluate((el) => { el.checked = true; el.dispatchEvent(new Event('input', { bubbles: true })); });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ip.settings.v1') || '{}').denoiseSys);
  check(hiddenMic && !hiddenSys, 'casilla oculta con «Micrófono» y visible con «Sonido del equipo»');
  check(before === false && saved === true, 'apagada por defecto y se guarda al marcarla');
  check(!errors.length, 'portada sin errores de JavaScript: ' + errors.slice(0, 3).join(' | '));
  await page.close();
}

// 3. Precisión con fondo.
const ALL = ['limpio', 'limpio+rnn', 'media', 'media+rnn', 'fuerte', 'fuerte+rnn', 'rosa-media', 'rosa-media+rnn'];
const variants = (process.argv[2] || ALL.join(',')).split(',');
const results = [];
for (const v of variants) {
  const [what, rnn] = [v.replace('+rnn', ''), v.endsWith('+rnn')];
  const [file, level] = what === 'limpio' ? [null, 'no'] : what.startsWith('rosa-') ? ['ruido-rosa.wav', what.slice(5)] : ['musica.wav', what];
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + 'prueba.html#precision');
  await page.evaluate(() => { document.getElementById('op-precision').open = true; });
  await page.waitForFunction(() => !document.getElementById('empezar').disabled, null, { timeout: 60000 });
  if (file) {
    await page.setInputFiles('#archivo-musica', path.join(FONDO, file));
    await page.waitForFunction(() => /s\)$/.test(document.getElementById('musica-nombre').textContent), null, { timeout: 30000 });
  }
  await page.selectOption('#musica-nivel', level);
  if (rnn) await page.check('#limpiar');
  const t0 = Date.now();
  await page.click('#empezar');
  await page.waitForFunction(() => !document.getElementById('informe-caja').hidden, null, { timeout: 600000 });
  const report = await page.inputValue('#informe').catch(() => '');
  const status = await page.textContent('#estado');
  const g = report.match(/Global:\s+([\d,]+) %/);
  const mixLine = (report.match(/Música de fondo:.*$/m) || [''])[0];
  const row = { variante: v, error: g ? g[1] + ' %' : 'sin dato (' + status + ')', informe: mixLine, segundos: Math.round((Date.now() - t0) / 1000), errores: errors.slice(0, 2) };
  results.push(row);
  console.log(JSON.stringify(row));
  fs.writeFileSync(`/tmp/informe-ruido-${v}.txt`, report);
  await page.close();
}
await browser.close();
server.close();
console.log('\n| Variante | Error de palabra |\n| --- | --- |');
for (const r of results) console.log(`| ${r.variante} | ${r.error} |`);
check(results.every((r) => /%$/.test(r.error)), 'todas las variantes terminaron con informe');
process.exit(fails ? 1 : 0);
