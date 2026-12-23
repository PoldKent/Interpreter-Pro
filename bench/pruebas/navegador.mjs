// Página única de pruebas (prueba.html) en Chromium, con los modelos Kroko y Firefox Translations reales. Comprueba la
// recomendación de hilos (sin navegador), la selección de partes, el informe único, «Detener» y el ajuste guardado.
// Uso: MODELS=<modelos Kroko> ORT=<onnxruntime-web 1.22.0/dist> node bench/pruebas/navegador.mjs   (unos 8 minutos)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from '../lc-hybrid/servidor.mjs';
import { decide, threadOptions } from '../../js/bench-perf.js';
import { analyze, stallText, verdict } from '../../js/bench-stalls.js';
import { krokoThreads, saveKrokoThreads } from '../../js/kroko-models.js';
import { MT_SENTENCES, keeps, usesTu } from '../../js/mt-bench-data.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { MODELS, ORT, FOTO } = process.env;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT.'); process.exit(2); }
let fails = 0;
const check = (ok, msg) => { console.log(`${ok ? 'BIEN ' : 'FALLO'} ${msg}`); if (!ok) fails++; };

// 1. Reglas, sin navegador.
{
  const row = (load, p90, o = {}) => ({ threads: { en: 1, es: 1 }, rtf: { max: load }, live: { p90 }, maxLag: 1, ...o });
  const cur = (load) => row(load, 1.8, { current: true });
  check(decide([cur(0.4), row(0.3, 1.7), cur(0.41)]).best, 'una mejora clara se recomienda');
  check(!decide([cur(0.4), row(0.38, 1.7), cur(0.4)]).best, 'una mejora del 5 % no se recomienda');
  check(!decide([cur(0.4), row(0.33, 1.7), cur(0.55)]).best, 'no se recomienda si el equipo varía más que la mejora');
  check(!decide([cur(0.4), row(0.2, 2.5), cur(0.4)]).best, 'no se recomienda si el texto sale más tarde');
  check(!decide([cur(0.4), row(0.2, 1.5, { incomplete: true }), cur(0.4)]).best, 'no se recomienda una medición incompleta');
  check(threadOptions({ en: 1, es: 2 }, 4, true).length === 3 && !threadOptions({ en: 1, es: 1 }, 4, false).length, 'repartos con 4 procesadores, y ninguno sin aislamiento de origen');
  const store = new Map();
  const g = { crossOriginIsolated: true, navigator: { hardwareConcurrency: 4 }, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  check(krokoThreads('es', g) === 2 && krokoThreads('en', g) === 1, 'hilos automáticos sin ajuste guardado');
  saveKrokoThreads({ en: 2, es: 3 }, g);
  check(krokoThreads('es', g) === 3 && krokoThreads('en', g) === 2, 'el ajuste guardado se usa');
  g.navigator.hardwareConcurrency = 8;
  check(krokoThreads('es', g) === 2, 'el ajuste no vale si cambian los procesadores');
  check(MT_SENTENCES.every((s) => (s.keep || []).every((k) => keeps(s.ref, k)) && !(s.lang === 'en' && usesTu(s.ref))), 'las referencias conservan sus datos y tratan de usted');
  check(verdict(0.47) === 'va sobrado' && /^da abasto casi siempre/.test(verdict(0.47, 7.06)) && /^va justo/.test(verdict(0.57, 2)) && /^al límite/.test(verdict(0.9, 7)), 'un equipo que se atrasa 7 s en una prueba no «va sobrado»');
  {
    const blocks = [];
    for (let i = 1; i <= 300; i++) for (const lang of ['en', 'es']) { const bad = i >= 200 && i < 204; blocks.push({ t: i * 1.28, lang, ms: bad ? 1500 : 500, lag: bad ? 7 : 2 }); }
    const a = analyze(blocks, [{ t: 257, cpu: 'critical', hidden: false, froze: 30 }]), text = stallText(a);
    check(a.stalls.length === 1 && /minuto 4:1\d, \d s: hasta 7,0 s de atraso; .* 3,0 veces lo normal .*procesador del equipo al límite/.test(text), `el informe dice cuándo y cómo se atrasó: ${text.split('\n').pop().trim()}`);
    check(/Sin atrasos/.test(stallText(analyze(blocks.slice(0, 100)))), 'sin atrasos lo dice');
  }
  check(!keeps('Llámenos al 305-555-0199', '305-555-0198') && !keeps('Tome 24 al día', '2'), 'un dato cambiado cuenta como perdido');
}

// 2. La página.
const server = await serve(ROOT, MODELS, ORT);
const browser = await chromium.launch({ args: ['--no-proxy-server', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const context = await browser.newContext({ viewport: { width: 1000, height: 1000 } });
const open = async (url) => {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('http://127.0.0.1:8123/' + url);
  await page.waitForFunction(() => !document.getElementById('empezar').disabled, null, { timeout: 60000 });
  return page;
};
const end = (page, s) => page.waitForFunction(() => !document.getElementById('informe-caja').hidden, null, { timeout: s * 1000 });

{
  const page = await open('prueba-traduccion.html');
  check(page.url().endsWith('prueba.html#traduccion') && await page.locator('#partes input:checked').count() === 1, 'la dirección antigua abre la parte de traducción');
  await page.close();
}
{
  const page = await open('prueba.html');
  if (FOTO) await page.screenshot({ path: `${FOTO}-inicio.png`, fullPage: true });
  check(await page.locator('#partes input:checked').count() === 3, 'las tres partes marcadas al abrir');
  await page.click('#empezar');
  await page.waitForFunction(() => /Midiendo/.test(document.getElementById('estado').textContent), null, { timeout: 120000 });
  check(await page.locator('#partes input').first().isDisabled(), 'no se puede cambiar la elección mientras mide');
  await page.click('#detener');
  await end(page, 10);
  check(/Detenida antes de terminar/.test(await page.inputValue('#informe')) && await page.locator('#empezar').isEnabled(), '«Detener» termina enseguida y se puede volver a empezar');
  await page.click('#empezar');
  await page.waitForFunction(() => document.getElementById('informe-caja').hidden);
  await end(page, 1200);
  const report = await page.inputValue('#informe');
  fs.writeFileSync('/tmp/informe-pruebas.txt', report);
  console.log(report.split('\nFRASES TRADUCIDAS')[0]);
  check(['PRECISIÓN Y VELOCIDAD', 'RENDIMIENTO', 'TRADUCCIÓN'].every((t) => report.includes(`##### ${t} #####`)) && !/No se pudo medir:/.test(report), 'un solo informe con las tres partes');
  check(/Global:\s+[\d,]+ %/.test(report) && /traduciendo con Firefox Translations: carga .* · traducción \d+ ms/.test(report) && /Firefox Translations: precisión \d/.test(report), 'cada parte trae sus cifras');
  if (FOTO) await page.screenshot({ path: `${FOTO}-final.png`, fullPage: true });
  await page.close();
}
check(!errors.length, `sin errores de JavaScript ${errors.slice(0, 3).join(' | ')}`);
await browser.close(); server.close();
console.log(fails ? `${fails} fallos` : 'Todo bien');
process.exit(fails ? 1 : 0);
