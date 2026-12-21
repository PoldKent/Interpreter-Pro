// Motor v1.5.0 en la aplicación real (index.html en Chromium), con la tarjeta gráfica y Whisper simulados y el audio de
// la prueba exigente por un micrófono falso. Comprueba que la corrección con Whisper no se desactiva sola:
//   1. Con el modelo ya guardado, la carga dice «cargando el modelo guardado en este equipo», no «descargando».
//   2. La versión de Whisper es la final (las frases acaban con el texto de Whisper).
//   3. Con correcciones lentas (7 s por frase) no se pausa ni se apaga: pasa a modo diferido y sigue corrigiendo.
//   4. Si el proceso de Whisper deja de responder, se vuelve a cargar solo y sigue corrigiendo.
//   5. Si da errores seguidos, también se vuelve a cargar solo.
//   6. Detener y Empezar no vuelve a cargar el modelo.
//   7. Ninguna frase queda pendiente y no hay errores de JavaScript.
// Uso: MODELS=<carpeta con los modelos Kroko> ORT=<onnxruntime-web 1.22.0/dist> node bench/motor/navegador.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { REFERENCIA_EXIGENTE } from '../../js/bench-ref.js';
import { serve } from '../lc-hybrid/servidor.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MODELS = process.env.MODELS, ORT = process.env.ORT;
if (!MODELS || !ORT) { console.error('Faltan MODELS y ORT (ver el comentario del principio).'); process.exit(2); }
const server = await serve(ROOT, MODELS, ORT);
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'BIEN ' : 'FALLO'} ${name}${detail ? ` — ${detail}` : ''}`); };

const browser = await chromium.launch({
  args: ['--no-proxy-server', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    `--use-file-for-fake-audio-capture=${path.join(ROOT, REFERENCIA_EXIGENTE.archivo)}`, '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/error simulado/.test(m.text())) errors.push(m.text()); });
await page.addInitScript(() => {
  localStorage.setItem('ip.settings.v1', JSON.stringify({ onboarded: true, source: 'mic', view: 'docked', settingsVersion: 8, historyMode: 'auto', idlePause: false }));
  const adapter = { isFallbackAdapter: false, info: { vendor: 'amd', architecture: 'rdna-4', device: '', description: 'prueba' }, features: new Set(['shader-f16']) };
  Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => adapter }, configurable: true });
  Object.defineProperty(navigator, 'deviceMemory', { value: 16, configurable: true });
  // El Whisper simulado pide a la página el texto de Kroko de la frase y devuelve «<texto> corregido».
  window.__motor = { mode: 'normal', loads: 0, jobs: 0, infos: [] };
  const ch = new BroadcastChannel('prueba-motor');
  ch.onmessage = (e) => {
    const m = e.data;
    if (m.load) { window.__motor.loads++; return; }
    if (m.ask == null) return;
    window.__motor.jobs++;
    const ip = window.__ip;
    const line = ip && (ip.transcript.findPending(m.ask) || ip.transcript.lines[ip.transcript.lines.length - 1]);
    const live = ip && ip.transcript.live;
    const text = (line && line.text) || (live && live.text) || '';
    ch.postMessage({ reply: m.ask, text, mode: window.__motor.mode });
    // Un error o un bloqueo solo una vez por cambio de modo.
    if (window.__motor.mode === 'hang') window.__motor.mode = 'normal';
    if (window.__motor.mode === 'error' && ++window.__motor.errs >= 3) window.__motor.mode = 'normal';
  };
});
await page.route('**/js/asr-worker.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'cross-origin' }, body: `
  const ch = new BroadcastChannel('prueba-motor');
  const waiting = new Map();
  ch.onmessage = (e) => { const r = e.data; if (r.reply != null && waiting.has(r.reply)) { waiting.get(r.reply)(r); waiting.delete(r.reply); } };
  const ask = (seg) => new Promise((res) => { waiting.set(seg, res); ch.postMessage({ ask: seg }); });
  self.onmessage = async (e) => { const m = e.data;
    if (m.type === 'load') {
      ch.postMessage({ load: true });
      self.postMessage({ type: 'cache', cached: true, missing: 0, files: 2 });
      for (let i = 1; i <= 10; i++) { await new Promise((r) => setTimeout(r, 150)); self.postMessage({ type: 'progress', file: 'encoder_model_fp16.onnx', loaded: i * 1.3e8, total: 1.3e9, status: 'progress' }); }
      self.postMessage({ type: 'stored', ok: true, missing: 0 });
      setTimeout(() => self.postMessage({ type: 'ready', device: 'webgpu', model: 'turbo', warmMs: 500, gpu: { name: 'amd rdna-4', f16: true } }), 200);
      return;
    }
    if (m.type !== 'transcribe') return;
    const r = await ask(m.segment);
    if (r.mode === 'hang') return;
    if (r.mode === 'error') { self.postMessage({ type: 'error', id: m.id, kind: m.kind, segment: m.segment, message: 'error simulado' }); return; }
    const delay = r.mode === 'slow' ? 7000 : 300;
    await new Promise((res) => setTimeout(res, delay));
    const text = r.text ? r.text + ' corregido' : '';
    const parts = m.kind === 'parts' ? m.pieces.map((p, i) => ({ text: i === 0 ? text : '', lang: p.lang })) : undefined;
    self.postMessage({ type: 'result', id: m.id, kind: m.kind, segment: m.segment, text, lang: m.hint || 'en', parts, ms: delay, seconds: m.audio.length / 16000 });
  };` }));
await page.goto('http://127.0.0.1:8123/');
await page.locator('#workspace [data-action="start"], [data-action="start"]').first().click();
const infos = [];
for (let i = 0; i < 600; i++) {
  const t = await page.evaluate(() => document.getElementById('engine-info').textContent).catch(() => '');
  if (!infos.includes(t)) infos.push(t);
  if (/corrección con Whisper/.test(t)) break;
  await page.waitForTimeout(100);
}
const st = () => page.evaluate(() => ({ state: window.__ip.corrector.state, mode: window.__ip.corrector.mode, loads: window.__motor.loads, jobs: window.__motor.jobs, stats: { ...window.__ip.corrector.stats }, info: document.getElementById('engine-info').textContent }));
ok('el modelo guardado se carga sin «descargando»', infos.some((t) => /cargando el modelo guardado en este equipo/.test(t)) && !infos.some((t) => /descargando/.test(t)), [...new Set(infos)].slice(0, 6).join(' | '));

await page.waitForTimeout(30000);
let s = await st();
const corrected = await page.evaluate(() => window.__ip.transcript.lines.filter((l) => /corregido/.test(l.text)).length);
ok('la versión final es la de Whisper', corrected >= 3 && s.stats.whisper >= 3, `${corrected} líneas corregidas; ${JSON.stringify(s.stats)}; ${s.info}`);

await page.evaluate(() => { window.__motor.mode = 'slow'; });
await page.waitForTimeout(85000);
s = await st();
const corrected2 = await page.evaluate(() => window.__ip.transcript.lines.filter((l) => /corregido/.test(l.text)).length);
ok('correcciones lentas: sigue activa, en modo diferido', s.state === 'ready' && s.mode === 'deferred' && corrected2 > corrected, `${s.state}/${s.mode}; ${corrected} → ${corrected2} líneas corregidas`);

await page.evaluate(() => { window.__motor.mode = 'normal'; });
await page.waitForTimeout(8000);
const loads0 = (await st()).loads;
await page.evaluate(() => { window.__motor.mode = 'hang'; });
await page.waitForTimeout(35000);
s = await st();
const corrected3 = await page.evaluate(() => window.__ip.transcript.lines.filter((l) => /corregido/.test(l.text)).length);
ok('modelo bloqueado: se vuelve a cargar solo', s.loads === loads0 + 1 && s.state === 'ready' && corrected3 > corrected2, `cargas ${loads0} → ${s.loads}; ${s.state}; corregidas ${corrected2} → ${corrected3}`);

await page.evaluate(() => { window.__motor.errs = 0; window.__motor.mode = 'error'; });
await page.waitForTimeout(25000);
s = await st();
ok('errores seguidos: se vuelve a cargar solo', s.loads === loads0 + 2 && s.state === 'ready', `cargas ${s.loads}; ${s.state}`);

await page.evaluate(() => window.__ip.stop());
await page.waitForTimeout(3000);
const loadsBefore = (await st()).loads;
await page.locator('[data-action="start"]:visible').first().click();
await page.waitForTimeout(15000);
s = await st();
ok('Detener y Empezar no vuelve a cargar el modelo', s.loads === loadsBefore && s.state === 'ready', `cargas ${loadsBefore} → ${s.loads}; ${s.state}`);

await page.evaluate(() => window.__ip.stop());
await page.waitForTimeout(9000);
const lines = await page.evaluate(() => window.__ip.transcript.lines.map((l) => ({ text: l.text, pending: !!l.pending })));
const pending = lines.filter((l) => l.pending);
ok('ninguna frase pendiente al terminar', pending.length === 0, `${lines.length} líneas; pendientes: ${pending.map((l) => l.text).join(' | ')}`);
ok('sin errores de JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
server.close();
const bad = results.filter((x) => !x.pass);
console.log(`\n${results.length - bad.length} de ${results.length} comprobaciones correctas.`);
process.exit(bad.length ? 1 : 0);
