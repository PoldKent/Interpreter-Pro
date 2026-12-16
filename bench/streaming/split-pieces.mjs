// Corrección por tramos de las frases con dos idiomas (v1.4.1): a partir de las frases y piezas que guardó
// kroko-phrases.mjs (con TOKENS=1), escribe los tramos de audio que la aplicación envía a Whisper (partPieces de
// js/kroko.js, el mismo corte adelantado SPLIT_SHIFT) en <llamada>.pieces-req.json.
// Uso: node split-pieces.mjs carpeta/<llamada>.json [desplazamiento en segundos]
// Después: python3 turbo-pieces.py carpeta/<llamada>.json y node split-whisper.mjs carpeta/<llamada>.json referencia.txt
import fs from 'fs';
import { splitLang, partPieces, SPLIT_SHIFT } from '../../js/kroko.js';
const [, , json, shiftArg] = process.argv;
const shift = shiftArg != null ? Number(shiftArg) : SPLIT_SHIFT;
const d = JSON.parse(fs.readFileSync(json));
let prev = null; const reqs = [];
for (const p of d.phrases) {
  const r = splitLang(p.en, p.es, prev); if (r.text) prev = r.lang;
  const pieces = partPieces(r.parts, p.start, p.samples, shift);
  if (pieces) pieces.forEach((x, i) => reqs.push({ id: p.id, i, lang: x.lang, offset: p.offset + x.from, samples: x.to - x.from }));
}
fs.writeFileSync(json.replace(/\.json$/, '.pieces-req.json'), JSON.stringify(reqs));
console.log(reqs.length, 'tramos');
