// Pausa de los modelos Kroko en los silencios largos. Los dos codificadores (inglés y español) trabajan igual en
// silencio que con voz; tras unos segundos sin voz, y solo si no hay ninguna frase abierta ni pendiente de ser
// definitiva, se deja de enviarles audio. Mientras tanto se guarda el audio reciente (búfer circular) y, al volver la
// voz, se les envía primero ese audio y después el nuevo, sin repetir ni perder muestras de lo que se envía.
// Los modelos solo cuentan el audio recibido: al reanudar, `skipped` dice cuántas muestras no se enviaron, para que
// quien sitúa las frases en el tiempo de los modelos (StreamEngine.base en main.js) las descuente.
// Mismo código en la aplicación (js/main.js), en la prueba de precisión (js/bench-live.js) y en el banco de pruebas
// de Node (bench/streaming/gate-sim.mjs). No depende del navegador.

const SR = 16000;
// Segundos sin voz antes de pausar y segundos de audio guardados para enviar al reanudar.
export const GATE_IDLE = 3;
export const GATE_KEEP = 1.5;
// Umbral para reanudar, como fracción del umbral de voz del detector de frases: más sensible que el de las frases,
// para que una voz suave despierte a los modelos aunque todavía no abra una frase.
export const GATE_WAKE = 0.5;
// Los modelos procesan el audio en bloques de 128 cuadros de 10 ms (1,28 s = 20 480 muestras). Al recortar el audio
// guardado se respeta esa cuadrícula, para que los bloques de los modelos caigan en los mismos instantes del audio
// que sin pausa: el texto de Kroko cambia algo según dónde cae cada palabra dentro del bloque, y sin esto cada
// reanudación movería la cuadrícula para el resto de la sesión (medido: ±1 punto de error en la consulta médica solo
// por ese desplazamiento, que taparía el efecto real de la pausa).
export const GATE_ALIGN = 20480;
// Al reanudar tras haber descartado audio, los modelos empiezan una secuencia nueva (desde cero) con el audio
// guardado, en vez de seguir con el estado de antes de la pausa. Medido con bench/streaming/gate-sim.mjs en 13 casos
// con pausas de 2 a 60 s (gate-cases.py): sin pausa 4,65 %, pausa con reinicio 3,63 %, pausa sin reinicio 4,72 %;
// primeras palabras perdidas 38, 31 y 44. Consulta médica con intérprete: 18,7 % sin pausa, 18,6 % con reinicio.
export const GATE_RESET = true;
const FRAME = 480; // 30 ms, como el detector de frases

// ¿Hay en el bloque algún tramo de 30 ms por encima del umbral?
export function hasVoice(block, thr) {
  for (let i = 0; i < block.length; i += FRAME) {
    const end = Math.min(block.length, i + FRAME);
    let sum = 0;
    for (let k = i; k < end; k++) sum += block[k] * block[k];
    if (Math.sqrt(sum / (end - i)) > thr) return true;
  }
  return false;
}

export class SilenceGate {
  constructor({ enabled = true, idle = GATE_IDLE, keep = GATE_KEEP, wake = GATE_WAKE, align = GATE_ALIGN, reset = GATE_RESET } = {}) {
    this.enabled = enabled; this.idleN = idle * SR; this.keepN = keep * SR; this.wake = wake; this.align = align; this.reset = reset;
    this.paused = false; this.quiet = 0; this.ring = []; this.ringLen = 0; this.skipped = 0;
    // Estadísticas: pausas, muestras no enviadas en total y muestras vistas.
    this.stats = { pauses: 0, skipped: 0, seen: 0 };
  }
  // Antes del detector de frases (en el mismo orden que la aplicación). Devuelve el bloque si debe enviarse ya a los
  // modelos, o null si queda guardado porque están en pausa.
  take(block) {
    this.stats.seen += block.length;
    if (!this.paused) return block;
    this.ring.push(block); this.ringLen += block.length;
    // Se conservan al menos `keep` segundos y se descarta lo más antiguo, respetando la cuadrícula de los modelos:
    // con reinicio, el audio guardado empieza en un borde de bloque de la sesión (el tiempo de los modelos vuelve a
    // contar desde ahí); sin reinicio, lo descartado es un múltiplo del bloque.
    const start = this.stats.seen - this.ringLen;
    let drop = this.reset
      ? Math.floor((this.stats.seen - this.keepN) / this.align) * this.align - start
      : Math.floor((this.ringLen - this.keepN) / this.align) * this.align;
    if (drop <= 0) return null;
    this.ringLen -= drop; this.skipped += drop;
    while (drop > 0) {
      const b = this.ring[0];
      if (b.length <= drop) { this.ring.shift(); drop -= b.length; } else { this.ring[0] = b.subarray(drop); drop = 0; }
    }
    return null;
  }
  // Después del detector de frases, con el mismo bloque. open: hay una frase abierta; busy: hay frases cerradas que
  // aún no son definitivas; thr: umbral de voz del detector. Devuelve null o, al reanudar, { blocks, skipped, reset }:
  // los bloques guardados (el último es el actual), las muestras descartadas desde la pausa y si los modelos deben
  // empezar una secuencia nueva con esos bloques (solo si se descartó audio).
  update(block, { open, busy, thr }) {
    const voice = hasVoice(block, thr * this.wake);
    if (this.paused) {
      if (!open && !voice) return null;
      return this.resume();
    }
    if (open || busy || voice) this.quiet = 0; else this.quiet += block.length;
    if (this.enabled && this.quiet >= this.idleN && !open && !busy) { this.paused = true; this.stats.pauses++; }
    return null;
  }
  // Reanuda ya (por ejemplo, al detener la escucha).
  resume() {
    if (!this.paused) return null;
    const out = { blocks: this.ring, skipped: this.skipped, reset: this.reset && this.skipped > 0 };
    this.stats.skipped += this.skipped;
    this.paused = false; this.quiet = 0; this.ring = []; this.ringLen = 0; this.skipped = 0;
    return out;
  }
}
