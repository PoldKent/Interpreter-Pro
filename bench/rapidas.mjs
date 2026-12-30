// Todas las pruebas que no necesitan modelos, en un solo paso (menos de 2 minutos). Las que usan el mismo puerto van una
// detrás de otra; el resto, a la vez. Se lanzan solas en cada cambio (.github/workflows/pruebas.yml).
// Una que falla se repite una vez: si entonces pasa, se avisa de que es intermitente.
// Uso: node bench/rapidas.mjs   (necesita Playwright con Chromium)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GROUPS = [
  ['pruebas/reglas', 'dictado/reglas', 'idioma/etiquetas', 'turnos/reglas', 'traduccion/usted', 'interfaz/claves', 'interfaz/navegador'],
  ['subtitulos/ajustes', 'subtitulos/historial', 'subtitulos/idiomas', 'subtitulos/muchas', 'subtitulos/orden', 'subtitulos/registros'],
  ['subtitulos/sesion', 'volumen/navegador', 'pruebas/celular'],
];
const run = (name) => new Promise((done) => {
  const t = Date.now(), p = spawn(process.execPath, [`bench/${name}.mjs`], { cwd: ROOT });
  let out = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
  const timer = setTimeout(() => { out += '\nSin terminar tras 3 minutos.'; p.kill('SIGKILL'); }, 180000);
  p.on('close', (code) => { clearTimeout(timer); done({ name, ok: code === 0, s: Math.round((Date.now() - t) / 1000), out }); });
});
const results = (await Promise.all(GROUPS.map(async (g) => { const r = []; for (const n of g) { let x = await run(n); if (!x.ok) x = { ...await run(n), again: x.out }; r.push(x); } return r; }))).flat();
for (const r of results) console.log(`${r.ok ? 'BIEN ' : 'FALLO'} ${r.name} (${r.s} s)${r.ok && r.again ? ' · INTERMITENTE: falló la primera vez' : ''}`);
const bad = results.filter((r) => !r.ok);
for (const r of bad) console.log(`\n===== ${r.name}\n${r.out.split('\n').filter((l) => !/^(BIEN|OK)\b/.test(l)).slice(-40).join('\n')}`);
console.log(bad.length ? `\n${bad.length} de ${results.length} con fallos` : `\nTodo bien: ${results.length} pruebas`);
process.exit(bad.length ? 1 : 0);
