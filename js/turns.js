// Corrección por turnos completos (v1.29.0, solo con tarjeta gráfica). El detector de voz corta el habla en frases de
// unos 6 s, a veces a mitad de una idea; con tan poco contexto, Whisper oye peor el español. Aquí se juntan las frases
// seguidas de un mismo idioma (hasta MAX_S) y, al acabar el turno, su audio va entero a Whisper. El texto nuevo se reparte
// entre las mismas líneas, así que la hora y la traducción de cada una siguen en su sitio. Mediciones: CHANGELOG 1.29.0.
import { partPieces } from './kroko.js';
import { clean, wordsOf, similarity, spokenLength, DISJOINT } from './phrase-text.js';
import { labelFor } from './text-lang.js';

const SR = 16000;
export const MAX_S = 20;   // lo más largo que se corrige de una vez (Whisper admite 30 s)
export const PAUSE_S = 3;  // un silencio más largo cierra el turno
const EXTRA = 2;           // palabras de más al final del turno que ya se consideran inventadas
const EDGE_S = 0.2;        // audio del tramo siguiente que se añade al final (ver close)
const MOST = 1.7;          // con más palabras que esto respecto a Kroko, Whisper repite o inventa
const SKIP = 4;            // palabras seguidas de Kroko que Whisper no trae: se las saltó (ver restore)

export class Turns {
  // send(turno): { id, lang, audio, kroko (texto de Kroko), items: [{ seg, part, parts }] }, con los tramos en orden.
  constructor(send) { this.send = send; this.audio = new Map(); this.items = []; this.count = 0; }
  // Audio de una frase cerrada; start: segundo en que empieza (null si no se sabe: esa frase corta el turno).
  hear(seg, audio, start) {
    this.audio.set(seg, { audio, start });
    // Frases que se quedaron sin versión final: no se guardan para siempre.
    while (this.audio.size > 30) this.audio.delete(this.audio.keys().next().value);
  }
  // Versión definitiva de Kroko de esa frase.
  final({ segment, text, lang, parts }) {
    const heard = this.audio.get(segment);
    this.audio.delete(segment);
    if (!heard || heard.start == null) { this.close(); return; }
    if (!text) return; // un ruido no corta el turno
    const { audio, start } = heard, list = parts && parts.length ? parts : [{ text, lang }];
    const pieces = partPieces(list, start, audio.length) || (list.length === 1 ? [{ from: 0, to: audio.length, lang: list[0].lang }] : null);
    if (!pieces) { this.close(); return; }
    pieces.forEach((p, i) => this.add({ kroko: list[i].text, seg: segment, part: i, parts: list.length, lang: p.lang, from: start + p.from / SR, to: start + p.to / SR, audio: audio.subarray(p.from, p.to) }));
  }
  add(x) {
    const first = this.items[0], last = this.items[this.items.length - 1];
    if (last && (last.lang !== x.lang || x.from - last.to > PAUSE_S || x.from < last.from || x.to - first.from > MAX_S)) this.close(x);
    this.items.push(x);
  }
  // next: el tramo que sigue. Su comienzo se añade al final (EDGE_S): cortado justo tras la última palabra, Whisper la
  // pierde o se salta media frase. Por eso también se repite el turno de un solo tramo.
  close(next = null) {
    const items = this.items;
    this.items = [];
    if (!items.length) return;
    const base = items[0].from, end = items[items.length - 1].to;
    const tail = next && Math.abs(next.from - end) < 0.05 ? next.audio.subarray(0, EDGE_S * SR) : null;
    if (items.length < 2 && !tail) return; // igual que la frase, ya corregida
    const size = Math.round((end - base) * SR), audio = new Float32Array(size + (tail ? tail.length : 0));
    for (const x of items) { const at = Math.round((x.from - base) * SR); audio.set(x.audio.subarray(0, Math.max(0, size - at)), at); }
    if (tail) audio.set(tail, size);
    this.send({ id: `turno-${++this.count}`, lang: items[0].lang, audio, kroko: items.map((x) => x.kroko).join(' '), items: items.map(({ seg, part, parts }) => ({ seg, part, parts })) });
  }
  clear() { this.audio.clear(); this.items = []; }
}

// ¿Vale la corrección del turno? kroko: lo que oyó el modelo en vivo.
export function turnValid(kroko, after, lang) {
  const n = spokenLength(kroko), m = spokenLength(after);
  if (!m || (m + 1) / (n + 1) > MOST) return false;
  if (labelFor(after, lang) !== lang) return false;
  const same = similarity(kroko, after);
  return !(wordsOf(kroko).length >= 3 && same != null && same < DISJOINT);
}

const key = (w) => w.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
// Whisper a veces se salta una frase entera, sobre todo la primera del turno. Donde faltan SKIP palabras seguidas o más
// de Kroko, se conservan. No se usa lo ya corregido frase a frase: Whisper repite a veces palabras al final de una frase.
export function restore(after, kroko, skip = SKIP, extra = EXTRA) {
  const neu = after.split(/\s+/).filter(Boolean), old = kroko.split(/\s+/).filter(Boolean);
  const a = old.map(key), b = neu.map(key), n = a.length, m = b.length, W = m + 1;
  const F = forward(a, b), out = [];
  let i = n, j = m, run = [];
  // Palabras que Whisper añade tras la última de Kroko: completa por su cuenta lo que quedó cortado.
  let k = m;
  while (k && F[n * W + k] === F[n * W + k - 1] + 1) k--;
  if (k && m - k >= extra) j = k;
  const flush = () => { if (run.length >= skip) out.push(...run); run = []; }; // todo va del final al principio
  while (i || j) {
    const f = F[i * W + j];
    if (i && j && f === F[(i - 1) * W + j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) { flush(); out.push(neu[--j]); i--; }
    else if (i && f === F[(i - 1) * W + j] + 1) run.push(old[--i]);
    else { flush(); out.push(neu[--j]); }
  }
  flush();
  return out.reverse().join(' ');
}
// Cambios mínimos de palabras entre los i primeros de a y los j primeros de b.
function forward(a, b) {
  const W = b.length + 1, F = new Uint16Array((a.length + 1) * W);
  for (let i = 0; i <= a.length; i++) for (let j = 0; j < W; j++) {
    F[i * W + j] = !i ? j : !j ? i : Math.min(F[(i - 1) * W + j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), F[(i - 1) * W + j] + 1, F[i * W + j - 1] + 1);
  }
  return F;
}

// Reparte el texto corregido entre las líneas del turno: empareja las palabras viejas y las nuevas (mínimos cambios) y
// corta donde acababa cada línea. Si el corte admite varios sitios, se prefiere el que sigue a un signo de puntuación.
export function shareText(text, lines) {
  const neu = text.split(/\s+/).filter(Boolean), old = [], ends = [];
  for (const l of lines) { old.push(...l.split(/\s+/).filter(Boolean)); ends.push(old.length); }
  const a = old.map(key), b = neu.map(key), n = a.length, m = b.length, W = m + 1;
  // F: cambios desde el principio; B: cambios hasta el final. Un corte (i, j) es óptimo si F + B es el mínimo.
  const F = forward(a, b), B = new Uint16Array((n + 1) * W);
  for (let i = n; i >= 0; i--) for (let j = m; j >= 0; j--) {
    B[i * W + j] = i === n ? m - j : j === m ? n - i : Math.min(B[(i + 1) * W + j + 1] + (a[i] === b[j] ? 0 : 1), B[(i + 1) * W + j] + 1, B[i * W + j + 1] + 1);
  }
  const best = F[n * W + m], out = [];
  let from = 0;
  ends.forEach((e, k) => {
    let cut = m;
    if (k < ends.length - 1) {
      const ok = [];
      for (let j = from; j <= m; j++) if (F[e * W + j] + B[e * W + j] === best) ok.push(j);
      cut = ok.find((j) => j > from && /[.?!,;:]$/.test(neu[j - 1])) ?? ok[0] ?? from;
    }
    out.push(neu.slice(from, cut).join(' '));
    from = cut;
  });
  return out;
}
