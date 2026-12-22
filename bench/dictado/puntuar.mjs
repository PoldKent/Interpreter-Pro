// Cuántos datos dictados quedan escritos enteros y correctos en pantalla. Lee cases.json (gen.py) y las frases que
// guarda streaming/kroko-phrases.mjs, les da formato con js/dictation.js igual que la aplicación y busca cada dato.
// Uso: node puntuar.mjs carpeta-audios carpeta-frases [--crudo] [--ver]   (--crudo: sin dar formato)
import fs from 'fs';
import { formatDictation } from '../../js/dictation.js';

const [, , dir, out, ...flags] = process.argv;
const cases = JSON.parse(fs.readFileSync(`${dir}/cases.json`, 'utf8'));
const table = {}; let good = 0, wrong = 0;
for (const c of cases) {
  const { phrases } = JSON.parse(fs.readFileSync(`${out}/${String(c.id).padStart(3, '0')}.json`, 'utf8'));
  const lines = [];
  for (const p of phrases) if (p.kroko) lines.push(flags.includes('--crudo') ? p.kroko : formatDictation(p.kroko, p.lang, lines.slice(-3).join(' ')));
  const text = lines.join('\n').toLowerCase(), compact = text.replace(/(\d)-(?=\d)/g, '$1');
  const has = (v) => (/^\d+$/.test(v) ? new RegExp(`(^|\\D)${v}(\\D|$)`).test(compact) : text.includes(v));
  const ok = [].concat(c.want).every(has);
  // Lo peor: un correo o un teléfono con aspecto correcto (nombre@servicio o 10 cifras) que no es el que se dijo.
  const seen = c.kind === 'email' ? text.match(/[^\s@]+@[^\s@]+\.[a-z]+/) : c.kind === 'phone' ? text.match(/\d{3}-\d{3}-\d{4}/) : null;
  const bad = !ok && !!seen;
  const k = `${c.lang} ${c.kind}`; table[k] ??= { bien: 0, 'mal con buen aspecto': 0, casos: 0 };
  table[k].casos++; if (ok) { table[k].bien++; good++; } if (bad) { table[k]['mal con buen aspecto']++; wrong++; }
  if (flags.includes('--ver') && !ok) console.log(`${c.id} ${bad ? '✗' : '·'} ${c.want}\n    ${lines.join(' | ')}`);
}
console.table(table);
console.log(`${good}/${cases.length} datos bien escritos; ${wrong} mal con buen aspecto`);
