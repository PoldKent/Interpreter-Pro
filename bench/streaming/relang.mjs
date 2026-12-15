// Elección del idioma dentro de cada frase, sin volver a calcular Kroko: usa las piezas de los dos modelos que
// guardó kroko-phrases.mjs con TOKENS=1 y escribe el texto final de cada llamada para puntuarlo con score.py.
// Variantes (VAR): phrase = como la aplicación (un idioma por frase); split = la frase se parte en las pausas
// (ningún modelo escribe nada durante GAP segundos) y cada tramo elige su idioma.
// Uso: VAR=split GAP=0.5 node relang.mjs carpeta-json carpeta-salida (TURN=1: corte por cambio de idioma con margen 1;
// también sirve el archivo «Descargar datos del corte de idioma» de la página de prueba, renombrado en minúsculas)
import fs from 'fs';
import path from 'path';
import { chooseLang, textOf, splitLang } from '../../js/kroko.js';
// Escribe <llamada>.txt (una línea por frase) y <llamada>.parts.json (partes por idioma de cada frase).

const [, , dir, out] = process.argv;
const VAR = process.env.VAR || 'phrase';
const GAP = Number(process.env.GAP || 0.5);
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(dir).filter((x) => /^[a-z0-9]+\.json$/.test(x))) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  let prev = null; const lines = []; const parts = [];
  for (const p of data.phrases) {
    if (!p.en) continue;
    if (VAR === 'phrase') {
      const lang = chooseLang(p.en, p.es, prev); const t = textOf(lang === 'en' ? p.en : p.es);
      if (t) prev = lang; lines.push(t); parts.push(t ? [{ text: t, lang }] : []);
    } else {
      const r = splitLang(p.en, p.es, prev, { gap: GAP, minWords: Number(process.env.MINW || 3), turn: process.env.TURN === undefined ? undefined : Number(process.env.TURN) });
      if (r.text) prev = r.lang; lines.push(r.text); parts.push(r.parts);
    }
  }
  fs.writeFileSync(path.join(out, f.replace('.json', '.txt')), lines.join('\n'));
  // Partes por frase (mismo orden que las frases con texto de Kroko), para combinarlas con la corrección de Whisper.
  fs.writeFileSync(path.join(out, f.replace('.json', '.parts.json')), JSON.stringify(parts));
}
