// Precisión de la versión final con la corrección por tramos (v1.4.1) frente a la de antes, con el mismo evaluador
// (score.py, lang 'mix', y langsplit.py). Necesita: kroko-phrases.mjs con TOKENS=1, turbo-phrases.py (Whisper de la
// frase entera), split-pieces.mjs y turbo-pieces.py.
// Uso: node split-whisper.mjs carpeta/<llamada>.json referencia.txt
// Versiones: kroko (sin tarjeta gráfica), antes (Whisper de la frase entera; en las frases con dos idiomas casi
// siempre se quedaba Kroko) y por tramos (cada tramo de Whisper frente al mismo tramo de Kroko, chooseParts).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { splitLang } from '../../js/kroko.js';
import { makeChooser } from '../../js/bench-choose.js';
const here = path.dirname(fileURLToPath(import.meta.url));
const [, , json, ref] = process.argv;
const d = JSON.parse(fs.readFileSync(json));
const pieces = JSON.parse(fs.readFileSync(json.replace(/\.json$/, '.pieces.json')));
const reqs = JSON.parse(fs.readFileSync(json.replace(/\.json$/, '.pieces-req.json')));
function run(variant) {
  let prev = null; const ch = makeChooser(); const lines = []; let split = 0;
  for (const p of d.phrases) {
    const r = splitLang(p.en, p.es, prev); if (r.text) prev = r.lang;
    const base = { text: r.text, lang: r.parts.length ? r.parts[0].lang : r.lang, parts: r.parts };
    ch.note(r.parts.length ? r.parts : [{ lang: r.lang }]);
    let out = base;
    const my = reqs.filter((q) => q.id === p.id);
    if (variant === 'tramos' && my.length) {
      split++;
      out = ch.choose(base, { split: true, parts: my.map((q) => ({ text: pieces[`${q.id}:${q.offset}:${q.samples}:${q.lang}`] || '', lang: q.lang })) });
    } else if (variant !== 'kroko') out = ch.choose(base, { text: p.whisper || '', lang: p.wlang });
    for (const x of out.parts && out.parts.length > 1 ? out.parts : [{ text: out.text }]) if (x.text) lines.push(x.text);
  }
  const f = path.join(os.tmpdir(), `split-whisper-${variant}.txt`);
  fs.writeFileSync(f, lines.join('\n'));
  const py = `import sys; sys.path.insert(0, ${JSON.stringify(here)}); from score import wer; from langsplit import split
r, h = open(sys.argv[1]).read(), open(sys.argv[2]).read(); e, n, _ = wer(r, h, 'mix'); s = split(r, h)
print(f"{e/n*100:.1f} % (inglés {s['en'][0]/max(1,s['en'][1])*100:.1f} / español {s['es'][0]/max(1,s['es'][1])*100:.1f})")`;
  return execFileSync('python3', ['-c', py, ref, f]).toString().trim() + (variant === 'tramos' ? ` · ${split} frases por tramos` : '');
}
for (const v of ['kroko', 'antes', 'tramos']) console.log(v.padEnd(7), run(v));
