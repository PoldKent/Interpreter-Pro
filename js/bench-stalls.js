// Cuándo y por qué se atrasa el motor durante una prueba larga (prueba.html). La carga media no lo muestra: un equipo
// puede ir desahogado diez minutos y quedarse 7 s atrás en un solo momento. Sin navegador, para poder probarlo.
import { dec } from './i18n.js';
import { PressureName } from './slowdown.js';

const num = (x, d) => dec(x.toFixed(d));
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const BLOCK_S = 1.28;
const STALL_S = 2; // al día, un modelo termina cada bloque con menos de 1,5 s de atraso

// Situación del equipo a partir de la carga y del mayor atraso (segundos). Una sola escala para todo el informe.
export function verdict(load, lag = 0) {
  if (load >= 1) return 'no da abasto: el texto se va retrasando';
  if (load >= 0.8) return 'al límite: el texto se retrasa a ratos';
  if (lag > 3) return 'da abasto casi siempre, pero se atrasa por momentos';
  return load >= 0.5 ? 'va justo: con otros programas abiertos el texto puede retrasarse' : 'va sobrado';
}

// blocks: [{ t (segundos desde el principio), lang, ms, lag }] en orden; notes: [{ t, cpu, hidden, froze (ms que la página
// estuvo parada) }]. Devuelve { stalls, start, end } con la carga del modelo más cargado al principio y al final.
export function analyze(blocks, notes = []) {
  const usual = {}; for (const l of ['en', 'es']) usual[l] = median(blocks.filter((b) => b.lang === l).map((b) => b.ms)) || 1;
  const stalls = [];
  for (const b of blocks) {
    if (!(b.lag > STALL_S)) continue;
    const from = b.t - b.ms / 1000, last = stalls[stalls.length - 1];
    if (last && from - last.to < 5) { last.to = b.t; last.lag = Math.max(last.lag, b.lag); } else stalls.push({ from, to: b.t, lag: b.lag });
  }
  for (const s of stalls) {
    // La causa puede empezar un poco antes de que se note el atraso.
    const near = (x) => x.t >= s.from - 3 && x.t <= s.to;
    s.slow = {}; for (const l of ['en', 'es']) s.slow[l] = Math.max(0, ...blocks.filter((b) => b.lang === l && near(b)).map((b) => b.ms / usual[l]));
    const n = notes.filter(near);
    s.cpu = ['critical', 'serious', 'fair', 'nominal'].find((c) => n.some((x) => x.cpu === c)) || '';
    s.hidden = n.some((x) => x.hidden);
    s.froze = Math.max(0, ...n.map((x) => x.froze || 0));
  }
  const end = blocks.length ? blocks[blocks.length - 1].t : 0;
  const load = (a, b) => Math.max(...['en', 'es'].map((l) => { const x = blocks.filter((k) => k.lang === l && k.t >= a && k.t < b); return x.length ? x.reduce((n, k) => n + k.ms, 0) / 1000 / BLOCK_S / x.length : 0; }));
  return { stalls, start: end >= 180 ? load(0, 60) : null, end: end >= 180 ? load(end - 60, end + 1) : null };
}

// Líneas para el informe.
export function stallText({ stalls, start, end }) {
  const out = [];
  if (start != null) out.push(`  Carga en el primer minuto: ${num(start, 2)}; en el último: ${num(end, 2)}`);
  if (!stalls.length) return out.concat(`  Sin atrasos de más de ${STALL_S} s`).join('\n');
  const worst = [...stalls].sort((a, b) => b.lag - a.lag).slice(0, 5).sort((a, b) => a.from - b.from);
  out.push(`  Atrasos de más de ${STALL_S} s: ${stalls.length}${stalls.length > 5 ? ' (los 5 mayores)' : ''}`);
  for (const s of worst) {
    const slow = `los bloques llegaron a tardar ${num(s.slow.en, 1)} veces lo normal en inglés y ${num(s.slow.es, 1)} en español`;
    out.push(`    minuto ${clock(Math.max(0, s.from))}, ${Math.max(1, Math.round(s.to - s.from))} s: hasta ${num(s.lag, 1)} s de atraso; ${slow}${s.cpu ? `; procesador del equipo ${PressureName[s.cpu]}` : ''}${s.froze > 500 ? `; la página estuvo parada ${num(s.froze / 1000, 1)} s` : ''}${s.hidden ? '; pestaña oculta' : ''}`);
  }
  return out.join('\n');
}
