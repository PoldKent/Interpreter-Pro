// Idioma con el que se etiqueta cada frase (v1.18.0): el inglés con acento hispano no debe acabar en español.
// Sin modelos ni audio: `node bench/idioma/etiquetas.mjs` comprueba las reglas con piezas escritas a mano.
// Con las piezas de llamadas en un solo idioma (kroko-phrases.mjs con TOKENS=1):
//   node bench/idioma/etiquetas.mjs carpeta-json recoma:en rec1:es …
// cuenta las palabras que salen con el otro idioma: seguidas, como en la aplicación, y poniendo antes de cada frase una
// en el idioma contrario (una conversación bilingüe, el caso difícil).
import fs from 'node:fs';
import path from 'node:path';
import { splitLang } from '../../js/kroko.js';
import { labelFor, accentedEnglish } from '../../js/text-lang.js';
import { makeChooser } from '../../js/bench-choose.js';

let bad = 0;
const ok = (name, got, want) => { const pass = got === want; if (!pass) bad++; console.log(`${pass ? 'BIEN ' : 'FALLO'} ${name}${pass ? '' : ` — ${got}, se esperaba ${want}`}`); };
// Una pieza por palabra, una cada 0,25 s, con la seguridad media indicada.
const toks = (text, lp) => text.split(' ').filter(Boolean).map((w, i) => ({ tok: ' ' + w, t: 1 + i * 0.25, lp }));
const langs = (en, es, prev, lpEn = -0.5, lpEs = -0.2) => splitLang(toks(en, lpEn), toks(es, lpEs), prev).parts.map((p) => p.lang).join('+');

// Después de una frase en español, el modelo de español escribe en inglés y con más seguridad que el de inglés.
ok('«Thank you for calling Ricoma» tras una frase en español', langs('Thank you for calling recover', 'Thank you for calling Ricoma', 'es', -1.2, -0.1), 'en');
ok('el modelo de inglés no escribió nada', langs('', 'I can do a lot of troubleshooting', 'es'), 'en');
ok('una sola palabra clara', langs('Hello', 'Hello', 'es'), 'en');
ok('una palabra de los dos idiomas sigue como estaba', langs('Okay', 'Okay', 'es'), 'es');
ok('español tras inglés', langs('I had the more than your', 'Gracias por llamar a Ricoma', 'en', -1.2, -0.2), 'es');
ok('español corto tras inglés', langs('the', 'gracias', 'en'), 'es');
ok('español con palabras en inglés', langs('the training of the software', 'necesito el training del software para mañana', 'es'), 'es');

ok('texto en inglés marcado como español', labelFor('Thank you for calling with Colma', 'es'), 'en');
ok('texto en español marcado como inglés', labelFor('Gracias por llamar a Ricoma', 'en'), 'es');
ok('un nombre no cambia de idioma', labelFor('Ricoma', 'es') + labelFor('Colma', 'en'), 'esen');
ok('una frase mezclada no cambia', labelFor('y dice pending activation', 'es'), 'es');

const choose = (k, w) => makeChooser().choose(k, w).text;
ok('Whisper oye inglés donde Kroko escribió español sin sentido', choose({ text: 'Senkiu Fercolin Ricoma', lang: 'es' }, { text: 'Thank you for calling Ricoma', lang: 'en' }), 'Thank you for calling Ricoma');
ok('Whisper traduce al inglés una frase en español', choose({ text: 'Gracias por llamar a la oficina', lang: 'es' }, { text: 'Thank you for calling the office', lang: 'en' }), 'Gracias por llamar a la oficina');
ok('Whisper traduce al español una frase en inglés', choose({ text: 'Thank you for calling Ricoma', lang: 'en' }, { text: 'Gracias por llamar a Ricoma', lang: 'es' }), 'Thank you for calling Ricoma');
ok('inglés pedido en español y escrito en inglés', choose({ text: 'old costumer portal', lang: 'en' }, { text: 'old customer portal', lang: 'es' }), 'old customer portal');
ok('accentedEnglish no acepta español', String(accentedEnglish('Ya está bien', 'Yes, I did')), 'false');

const [dir, ...calls] = process.argv.slice(2);
for (const c of calls) {
  const [name, lang] = c.split(':');
  const phrases = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8')).phrases.filter((p) => p.en);
  const words = (r) => r.parts.filter((p) => p.lang !== lang).reduce((n, p) => n + p.text.split(/\s+/).length, 0);
  let prev = null, seq = 0, hard = 0, total = 0;
  for (const p of phrases) {
    const r = splitLang(p.en, p.es, prev); if (r.text) prev = r.lang;
    total += r.text.split(/\s+/).filter(Boolean).length; seq += words(r);
    hard += words(splitLang(p.en, p.es, lang === 'en' ? 'es' : 'en'));
  }
  console.log(`${name} (${lang}, ${total} palabras): ${seq} con el otro idioma; con una frase del otro idioma antes de cada una, ${hard}`);
}
if (bad) { console.log(`${bad} fallos`); process.exit(1); }
