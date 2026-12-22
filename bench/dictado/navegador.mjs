// Datos dictados en la aplicación real (index.html en Chromium, con los modelos Kroko y un micrófono falso).
// Comprueba que cada dato del audio aparece entero, en una sola línea, y que no hay errores de JavaScript.
// Uso: MODELS=<modelos Kroko> ORT=<onnxruntime-web 1.22.0/dist> node bench/dictado/navegador.mjs audio.wav dato1 [dato2 …]
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from '../lc-hybrid/servidor.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [, , wav, ...wants] = process.argv;
const { MODELS, ORT } = process.env;
if (!MODELS || !ORT || !wants.length) { console.error('Faltan MODELS, ORT, el audio o los datos (ver el comentario del principio).'); process.exit(2); }
const server = await serve(ROOT, MODELS, ORT);
const browser = await chromium.launch({ args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
  `--use-file-for-fake-audio-capture=${path.resolve(wav)}%noloop`, '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.addInitScript(() => localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: 'mic', view: 'docked', settingsVersion: 8, historyMode: 'auto', engine: 'kroko' })));
const port = server.address ? server.address().port : server.port;
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForFunction(() => window.__ip, null, { timeout: 60000 });
await page.locator('[data-action="start"]:visible').first().click();
await page.waitForFunction(() => document.body.dataset.running === 'true', null, { timeout: 120000 });
await page.waitForTimeout((fs.statSync(wav).size / 32000 + 4) * 1000);
const lines = await page.evaluate(() => window.__ip.transcript.lines.map((l) => l.text));
console.log(lines.map((l) => '  ' + l).join('\n'));
let fails = 0;
for (const w of wants) { const ok = lines.some((l) => l.toLowerCase().includes(w.toLowerCase())); if (!ok) fails++; console.log(`${ok ? 'BIEN ' : 'FALLO'} ${w}`); }
if (errors.length) { fails++; console.log('Errores de JavaScript:', errors); }
if (process.env.FOTO) await page.screenshot({ path: process.env.FOTO });
await browser.close(); server.close && server.close();
process.exit(fails ? 1 : 0);
