import { ui, dec } from './i18n.js';
// Por qué se atrasa el texto: velocidad de los modelos según dónde está la ventana de Interpreter Pro y carga de todo el
// procesador en cada atasco. Los modelos pueden ir sobrados casi toda la llamada y atascarse por tramos, y desde fuera
// no se distingue si la culpa es de otro programa o de que Windows frena la página que está detrás de otra ventana.
// Se muestra en Información técnica. No depende del navegador, salvo watchCpu.
const PLACE = { front: ui('delante'), behind: ui('detrás de otra ventana'), hidden: ui('oculta o minimizada') };
export const PressureName = { nominal: ui('libre'), fair: ui('normal'), serious: ui('alto'), critical: ui('al límite') };
const num = (x, d) => dec(x.toFixed(d));

export class Slowdown {
  constructor() { this.cpu = ''; this.reset(); }
  reset() { this.speed = {}; this.stalls = []; }
  // Un bloque de audio de `seconds` procesado en `ms`.
  block(place, ms, seconds) {
    const s = this.speed[place] || (this.speed[place] = { ms: 0, seconds: 0 });
    s.ms += ms; s.seconds += seconds;
  }
  // Se saltaron `seconds` de audio. Los saltos seguidos (menos de 15 s entre ellos) son el mismo atasco.
  skipped(place, seconds, now = Date.now()) {
    const last = this.stalls[this.stalls.length - 1];
    if (last && now - last.end < 15000) { last.end = now; last.seconds += seconds; if (this.cpu) last.cpu = this.cpu; } else {
      this.stalls.push({ start: now, end: now, seconds, place, cpu: this.cpu });
      if (this.stalls.length > 20) this.stalls.shift();
    }
  }
  // Vacío mientras no haya habido ningún atasco.
  text() {
    if (!this.stalls.length) return '';
    const speed = Object.keys(PLACE).filter((k) => this.speed[k]).map((k) => `${PLACE[k]} ${num(this.speed[k].ms / 1000 / this.speed[k].seconds, 2)}`);
    const stalls = this.stalls.slice(-3).map((s) => ui`${new Date(s.start).toTimeString().slice(0, 5)} (ventana ${PLACE[s.place]}${s.cpu ? ui`, procesador del equipo ${PressureName[s.cpu] || s.cpu}` : ''})`);
    return ui`Carga de los modelos según la ventana (por encima de 1 no siguen el habla): ${speed.join(', ')} · Últimos atascos: ${stalls.join('; ')}`;
  }
}

// Dónde está la ventana. docs: los documentos que muestran los subtítulos (la página y la ventana flotante).
export function placeOf(docs) {
  if (docs.some((d) => d.hasFocus())) return 'front';
  return docs[0].visibilityState === 'hidden' ? 'hidden' : 'behind';
}

// Carga de todo el procesador, con los demás programas (Compute Pressure, Chrome 125 o posterior), en slow.cpu.
// Devuelve la función que deja de mirarla.
export function watchCpu(slow, g = globalThis) {
  if (!g.PressureObserver) return () => {};
  try {
    const o = new g.PressureObserver((r) => { slow.cpu = r[r.length - 1].state; });
    Promise.resolve(o.observe('cpu', { sampleInterval: 2000 })).catch(() => {});
    return () => o.disconnect();
  } catch (e) { return () => {}; /* el navegador no lo permite */ }
}
