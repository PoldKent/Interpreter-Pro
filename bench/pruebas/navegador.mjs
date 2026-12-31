// Página de pruebas (prueba.html) en Chromium, con los modelos Kroko y Firefox Translations reales: las tres partes, el
// resumen corto, «Detener», la comparación con la vez anterior y, con el procesador frenado, que «Uso real» lo detecta.
// Las reglas sin navegador están en bench/pruebas/reglas.mjs.
// Uso: MODELS=<modelos Kroko> ORT=<onnxruntime-web 1.22.0/dist> node bench/pruebas/navegador.mjs [--lento]   (unos 12 minutos)
//   --lento: solo el equipo lento simulado; --normal: todo lo demás (con otro PORT se pueden lanzar a la vez). --corrector: añade el corrector a prueba. FOTO=<prefijo>: guarda capturas.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from '../lc-hybrid/servidor.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { MODELS, ORT, FOTO } = process.env;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT.'); process.exit(2); }
let fails = 0;
const check = (ok, msg) => { console.log(`${ok ? 'BIEN ' : 'FALLO'} ${msg}`); if (!ok) fails++; };
const slowOnly = process.argv.includes('--lento'), normalOnly = process.argv.includes('--normal');

const PORT = Number(process.env.PORT) || 8123;
const server = await serve(ROOT, MODELS, ORT, PORT);
const browser = await chromium.launch({ args: ['--no-proxy-server', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const context = await browser.newContext({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: FOTO ? 2 : 1 });
const open = async (url, ctx = context) => {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${PORT}/${url}`);
  await page.waitForFunction(() => !document.getElementById('empezar').disabled, null, { timeout: 60000 });
  return page;
};
const end = (page, s) => page.waitForFunction(() => !document.getElementById('informe-caja').hidden, null, { timeout: s * 1000 });
const foto = (page, name) => (FOTO ? page.screenshot({ path: `${FOTO}-${name}.png`, fullPage: true }) : null);
const level = (page, id) => page.getAttribute(`.parte[data-parte="${id}"]`, 'data-nivel');

if (!slowOnly) {
  const old = await open('prueba-traduccion.html');
  check(old.url().endsWith('prueba.html#traduccion') && await old.locator('#partes input:checked').count() === 1, 'la dirección antigua abre la parte de traducción');
  await old.close();
  const page = await open('prueba.html');
  await foto(page, 'inicio');
  check(await page.locator('#partes input:checked').count() === 3, 'las tres partes marcadas al abrir');
  await page.click('#empezar');
  await page.waitForFunction(() => /Midiendo/.test(document.getElementById('estado').textContent), null, { timeout: 120000 });
  check(await page.locator('#partes input').first().isDisabled(), 'no se puede cambiar la elección mientras mide');
  await page.click('#detener');
  await end(page, 10);
  check(/Detenida antes de terminar/.test(await page.inputValue('#informe')) && await page.locator('#empezar').isEnabled(), '«Detener» termina enseguida y se puede volver a empezar');

  await page.click('#empezar');
  await page.waitForFunction(() => document.getElementById('informe-caja').hidden);
  await page.waitForFunction(() => /escuchando, traduciendo/.test(document.getElementById('estado').textContent) && document.querySelectorAll('#escena-texto .cap-tr:not(:empty)').length > 1, null, { timeout: 300000 });
  check(await page.evaluate(() => { const v = document.getElementById('escena-video'); return !v.paused && v.videoWidth === 1280 && v.currentTime > 0; }), 'en «Uso real» suena el vídeo de fondo y se ven los subtítulos traducidos');
  await foto(page, 'uso');
  await end(page, 900);
  const report = await page.inputValue('#informe'), brief = await page.inputValue('#resumen');
  fs.writeFileSync('/tmp/informe-pruebas.txt', report);
  console.log(`${brief}\n(${brief.length} caracteres)`);
  check(['SUBTÍTULOS', 'USO REAL', 'TRADUCCIÓN'].every((t) => report.includes(`##### ${t} #####`)) && !/No se pudo medir:/.test(report), 'las tres partes en el informe');
  check(brief.length < 2500 && /error [\d,]+ % ±/.test(brief) && /USO REAL .*Carga [\d,]+\/[\d,]+.*saltado/.test(brief) && /Traducción de la llamada \d/.test(brief), 'el resumen cabe en el chat y trae las cifras');
  check((await Promise.all(['precision', 'uso', 'traduccion'].map((id) => level(page, id)))).every(Boolean), 'cada tarjeta da su respuesta');
  await foto(page, 'final');
  await page.close();

  const again = await open('prueba.html#precision');
  await again.click('#empezar');
  await end(again, 300);
  check(/FRENTE A LA VEZ ANTERIOR .*igual: Precisión/.test(await again.inputValue('#resumen')) && await again.locator('#cambios li').count() >= 2, 'compara con la vez anterior: el mismo audio da la misma precisión');
  await again.close();
}
if (process.argv.includes('--corrector')) {
  // Corrector a prueba (MODELS/tinyasr: en-es-it-pt.tzf.gz y silero_vad.onnx.gz de TelegramMessenger/TinyASR). Unos 4 minutos.
  const page = await open('prueba.html#corrector');
  await page.click('#empezar');
  await end(page, 560);
  const brief = await page.inputValue('#resumen');
  console.log(brief);
  const [, a, b] = (brief.match(/Error de ([\d,]+) % a ([\d,]+) %/) || []).map((x) => Number(x.replace(',', '.')));
  check(await level(page, 'corrector') && b < a, `el corrector baja los errores (${a} % a ${b} %)`);
  check(/TEXTO CORREGIDO\n  \[ES\]/.test(await page.inputValue('#informe')), 'el informe trae el texto antes y después');
  await foto(page, 'corrector');
  await page.close();
}
if (!normalOnly) {
  // Equipo lento: mientras suena el vídeo, cada bloque de los modelos tarda 2,5 s más (la aplicación espera hasta 8 s antes de saltarse audio).
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 1000 } });
  await ctx.route('**/js/kroko-worker.js', async (route) => {
    const r = await route.fetch();
    const body = (await r.text()).replace('const toks = await s.decode(1);', 'const toks = await s.decode(1); if (late && fed / 16000 % 45 > 20) await new Promise((r) => setTimeout(r, 2500));');
    await route.fulfill({ response: r, body });
  });
  const page = await open('prueba.html#precision,uso', ctx);
  await page.click('#empezar');
  await end(page, 600);
  const brief = await page.inputValue('#resumen');
  console.log(brief);
  check(await level(page, 'uso') !== 'bien' && Number((brief.match(/saltado ([\d,]+)/) || [0, '0'])[1].replace(',', '.')) > 3, 'con el procesador saturado solo en uso real, la prueba lo detecta');
  check(await page.locator('#consejos li').count() > 0, 'y dice qué conviene hacer');
  await foto(page, 'lento');
  await ctx.close();
}
check(!errors.length, `sin errores de JavaScript ${errors.slice(0, 3).join(' | ')}`);
await browser.close(); server.close();
console.log(fails ? `${fails} fallos` : 'Todo bien');
process.exit(fails ? 1 : 0);
