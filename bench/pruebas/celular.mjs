// Página de pruebas en un celular simulado con tarjeta gráfica (sin modelos): no debe cargar Whisper ni los traductores
// de la tarjeta gráfica, que agotan la memoria, y si el navegador cierra la página conserva lo medido.
// Uso: node bench/pruebas/celular.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from '../lc-hybrid/servidor.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 8151;
const server = await serve(ROOT, '/sin-modelos', '/sin-ort', PORT);
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
let fails = 0;
const errors = [];
const check = (ok, msg) => { console.log(`${ok ? 'BIEN ' : 'FALLO'} ${msg}`); if (!ok) fails++; };
async function open(device, memory) {
  const ctx = await browser.newContext(device);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript((gb) => {
    const info = { vendor: 'qualcomm', architecture: 'adreno-7xx', description: '' };
    Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => ({ info, features: new Set(['shader-f16']) }) } });
    Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: gb });
  }, memory);
  await page.goto(`http://127.0.0.1:${PORT}/prueba.html`);
  await ready(page);
  return page;
}
const ready = (page) => page.waitForFunction(() => !document.getElementById('empezar').disabled, null, { timeout: 30000 });
const llm = (page) => page.evaluate(() => [...document.querySelectorAll('#cands input:checked')].map((i) => i.value).filter((v) => /gemma|qwen/.test(v)).length);

const pc = await open({ viewport: { width: 1000, height: 900 } }, 8);
check(/tarjeta gráfica qualcomm/.test(await pc.textContent('#equipo')) && await pc.locator('#movil').isHidden() && await llm(pc) > 0, 'en un ordenador con esa tarjeta gráfica sí se usa');
const small = await open({ viewport: { width: 1000, height: 900 } }, 4);
check(/sin tarjeta gráfica útil/.test(await small.textContent('#equipo')) && await llm(small) === 0, 'con 4 GB de memoria no se usa, como en la aplicación');

const phone = await open(devices['Pixel 7'], 8);
check(/sin tarjeta gráfica útil/.test(await phone.textContent('#equipo')) && await llm(phone) === 0, 'en el celular no se usa');
check(/275 MB/.test(await phone.textContent('#descarga')) && await phone.locator('#movil').isVisible(), 'la descarga anunciada es la pequeña y avisa de qué modelo mide');
if (process.env.FOTO) await phone.screenshot({ path: `${process.env.FOTO}-celular.png` });

// El navegador cierra la página mientras prepara los modelos.
const asked = [];
phone.on('request', (r) => asked.push(r.url()));
await phone.route('**/js/kroko-worker.js', () => {}); // la preparación no termina nunca
await phone.click('#empezar');
await phone.waitForTimeout(3000);
check(!asked.some((u) => /asr-worker|mt-llm-worker/.test(u)), 'no abre Whisper');
// Playwright no deja seguir usando una página que se cerró sola: se guarda lo anotado y se devuelve tras recargar.
const again = async () => { await phone.reload(); await ready(phone); await phone.waitForTimeout(300); };
const noted = await phone.evaluate(() => sessionStorage.getItem('ip.pruebas.curso'));
await again();
check(await phone.locator('#informe-caja').isHidden(), 'recargar a propósito no cuenta como cierre');
await phone.evaluate((v) => sessionStorage.setItem('ip.pruebas.curso', v), noted);
await again();
check(/se cerró sola durante «Subtítulos»/.test(await phone.textContent('#estado')) && /AVISO/.test(await phone.inputValue('#resumen')), 'al volver dice en qué parte se cerró');

// Con una parte ya terminada, se conserva.
await phone.evaluate(() => sessionStorage.setItem('ip.pruebas.curso', JSON.stringify({ part: 'Uso real', step: 'x', text: 'RESUMEN A\nerror 4 %\n\n##### SUBTÍTULOS #####\ndetalle\n' })));
await again();
check(/^RESUMEN A\nerror 4 %\nAVISO.*Uso real/.test(await phone.inputValue('#resumen')) && /detalle/.test(await phone.inputValue('#informe')), 'conserva lo que ya estaba medido');
if (process.env.FOTO) await phone.screenshot({ path: `${process.env.FOTO}-cierre.png`, fullPage: true });
await again();
check(await phone.locator('#informe-caja').isHidden(), 'y solo lo dice una vez');
check(!errors.length, `sin errores de JavaScript ${errors.slice(0, 3).join(' | ')}`);
await browser.close(); server.close();
console.log(fails ? `${fails} fallos` : 'Todo bien');
process.exit(fails ? 1 : 0);
