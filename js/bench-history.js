// Última medición de cada audio, guardada en este equipo, para decir en la siguiente si la versión nueva o un ajuste
// mejoró algo. Claves «ip.*»: «Borrar todos los datos» también la quita. Solo cifras; ni audio ni texto.
import { ui, dec } from './i18n.js';
import { compare } from './bench-score.js';

const KEY = 'ip.pruebas.v1', MAX = 12;
const read = (g) => { try { return JSON.parse(g.localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
export const lastRun = (id, g = globalThis) => read(g)[id] || null;
// run: { date, version, calm: { segs: [[errores, palabras]], live, load } | null, real: { missing, skipped, load } | null }
export function saveRun(id, run, g = globalThis) {
  const all = read(g);
  // Una parte que esta vez no se midió conserva la medición anterior.
  all[id] = { ...all[id], ...Object.fromEntries(Object.entries(run).filter(([, v]) => v)) };
  const keep = Object.entries(all).sort((a, b) => (a[1].date < b[1].date ? 1 : -1)).slice(0, MAX);
  try { g.localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep))); } catch (e) { /* sin almacenamiento */ }
}
// Prueba en curso: { part, step, text }. Solo sigue aquí si el navegador cerró la página a mitad (al recargarla o cerrarla
// a propósito se borra). En sessionStorage: es de esta pestaña, así que otra que se abra mientras tanto no la ve.
const UNFINISHED = 'ip.pruebas.curso';
export function keepUnfinished(u, g = globalThis) {
  try { if (u) g.sessionStorage.setItem(UNFINISHED, JSON.stringify(u)); else g.sessionStorage.removeItem(UNFINISHED); } catch (e) { /* sin almacenamiento */ }
}
export function takeUnfinished(g = globalThis) {
  try { const u = JSON.parse(g.sessionStorage.getItem(UNFINISHED)); g.sessionStorage.removeItem(UNFINISHED); return u; } catch (e) { return null; }
}
export const packSegs = (segs) => segs.map((s) => [s.err, s.n]);
const unpack = (a) => a.map(([err, n]) => ({ err, n }));

const num = (x, d) => dec(x.toFixed(d));
// Tiempos y carga varían solos entre dos pasadas: por debajo del 15 % se da por igual.
const shift = (a, b) => (!a || !b ? 'igual' : b < a * 0.85 ? 'mejor' : b > a * 1.15 ? 'peor' : 'igual');
// Frases «mejor / igual / peor que la vez anterior». [{ verdict, text }]
export function changes(prev, now) {
  const out = [];
  if (!prev) return out;
  if (prev.calm && now.calm) {
    const c = compare(unpack(prev.calm.segs), unpack(now.calm.segs));
    if (c) out.push({ verdict: c.verdict, text: c.verdict === 'igual' ? ui`Precisión: sin cambio claro (${num(c.diff * 100, 1)} puntos)` : ui`Precisión: ${num(Math.abs(c.diff) * 100, 1)} errores ${c.diff < 0 ? ui('menos') : ui('más')} por cada 100 palabras` });
    out.push({ verdict: shift(prev.calm.live, now.calm.live), text: ui`Texto en vivo: de ${num(prev.calm.live, 2)} a ${num(now.calm.live, 2)} s` });
  }
  if (prev.real && now.real) {
    const d = now.real.skipped - prev.real.skipped;
    out.push({ verdict: Math.abs(d) < 2 ? 'igual' : d < 0 ? 'mejor' : 'peor', text: ui`Audio saltado en uso real: de ${num(prev.real.skipped, 0)} a ${num(now.real.skipped, 0)} s` });
    out.push({ verdict: shift(prev.real.load, now.real.load), text: ui`Carga en uso real: de ${num(prev.real.load, 2)} a ${num(now.real.load, 2)}` });
  }
  return out;
}
