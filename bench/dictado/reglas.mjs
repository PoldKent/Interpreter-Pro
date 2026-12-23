// Reglas de escritura de los datos dictados (js/dictation.js), sin audio: lo que debe cambiar y lo que no debe tocarse.
// Uso: node reglas.mjs
import { formatDictation as f, midDictation } from '../../js/dictation.js';
import { Transcript } from './transcripcion.mjs';
import { similarity, clean, spokenLength } from '../../js/phrase-text.js';
import { pickBest } from '../../js/score.js';

const cases = [
  // [idioma, oído, escrito, lo dicho antes]
  ['en', "it's KDS for zero at Yahoo.com.", "it's kds40@yahoo.com."],
  ['en', 'Kilo Delta Sierra, 4-0.', 'KDS40.'],
  ['en', 'My email is Sarah underscore Parker ninety one at yahoo dot com', 'My email is sarah_parker91@yahoo.com'],
  ['en', 'my email is B as in boy, O as in Oscar, two two at gmail.com', 'my email is bo22@gmail.com'],
  ['en', 'john underscore miller at yahoo.com. I prefer the yahoo one.', 'john_miller@yahoo.com. I prefer the yahoo one.'],
  ['es', 'Mi correo es Pedro cincuenta y uno arroba gmail punto com', 'Mi correo es pedro51@gmail.com'],
  ['es', 'Nora, raya baja, TX, raya baja, setenta y uno, arroba hotmail.com', 'nora_tx_71@hotmail.com'],
  ['es', 'Mi correo es V de Victor, be, ce, tres cero arroba empresa punto com punto mx', 'Mi correo es vbc30@empresa.com.mx'],
  ['en', 'You can call me at three oh five, five five five, oh one nine eight', 'You can call me at 305-555-0198'],
  ['en', 'My number is one eight hundred', 'My number is one eight hundred'],
  ['es', 'Mi teléfono es siete ocho seis, dos doce, cuarenta y dos cero nueve', 'Mi teléfono es 786-212-4209'],
  ['es', 'cinco uno dos, cuatro cuatro', '51244', 'Mi teléfono es 786'],
  ['en', 'I live at seventy seventy nine park road, apartment four B, zip code three three one two five', 'I live at 7079 Park Road, apartment 4B, zip code 33125'],
  ['en', 'It is one hundred twenty three Main Street', 'It is 123 Main Street'],
  ['es', 'Calle Flores número mil doscientos treinta y cuatro, apartamento dos', 'Calle Flores número 1234, apartamento 2'],
  // Falta una cifra: sigue faltando.
  ['en', 'My phone number is three oh five, five five five, oh one nine', 'My phone number is 305555019'],
  // No se tocan.
  ...['I waited like fifteen minutes and called two or three times.', 'One, two, three, go.', 'like from one, two, three, four, six, seven, they come out loose',
    'You can log in at yahoo.com', 'Look for it at empresa.com and send it to me', 'I was born in nineteen eighty five', 'call me at ten thirty', 'I have an email for you two',
    'My email is Papa Romeo, my tungle, four five at outlook.com', '4-0 at yahoo.com', 'The dose is ten, twenty, thirty milligrams', 'We stayed at the hotel in India'].map((x) => ['en', x, x]),
  ...['Tome dos o tres pastillas, de tres a cinco veces', 'Uno, dos, tres.', 'El punto es que no funciona', 'Tengo cincuenta y cinco años y dos hijos', 'raya baja, TX, raya baja, 71, arroba hotmail.com',
    'Nací en mil novecientos ochenta', 'a las cuatro cuarenta y cinco'].map((x) => ['es', x, x]),
];
let bad = 0;
const check = (name, got, want) => { if (got !== want) { bad++; console.log(`✗ ${name}\n   sale:   ${got}\n   espera: ${want}`); } };
for (const [lang, heard, want, before] of cases) {
  const got = f(heard, lang, before);
  check(heard, got, want);
  check(`dos veces: ${heard}`, f(got, lang, before), want);
}
check('en medio de un teléfono', midDictation('my phone number is three oh five', 'en'), true);
check('teléfono completo', midDictation('my phone number is three oh five five five five oh one nine eight', 'en'), false);
check('pregunta', midDictation('what was the email that you used for that account', 'en'), false);
check('conversación normal', midDictation('and I bought a machine from you guys', 'en'), false);
check('Whisper y Kroko, mismo teléfono', similarity('three oh five five five five oh one nine eight', '305-555-0198') > 0.9, true);
// Limpieza de la frase antes del formato: las cifras repetidas de un dato no son un bucle del modelo.
for (const [lang, heard, want] of [
  ['en', 'My number is three zero five five five five zero one nine eight.', 'My number is 305-555-0198.'],
  ['es', 'mi teléfono es tres cero cinco cinco cinco cinco cero uno nueve ocho', 'mi teléfono es 305-555-0198'],
  ['en', 'It is one one one one Main Street', 'It is 1111 Main Street'],
  ['en', 'the zip code is three three oh oh oh', 'the zip code is 33000'],
  ['es', 'cinco cinco cinco cinco cinco', '55555'],
  ['en', '305-555-0198.', '305-555-0198.'], ['en', '911', '911'],
  ['en', 'no no no no', 'no no'], ['es', 'No, no, no.', 'No, no, no.'], ['es', '¡Sí, sí, sí, sí!', '¡Sí, sí, sí, sí!'], ['en', 'no no no no no no', 'no no'], ['en', 'no '.repeat(30), ''], ['en', 'E-e-e-e-e-e', ''], ['en', 'oh oh oh I see', 'oh oh I see'],
  ['en', 'the 5 the 5 the 5 the 5 the 5', ''], ['en', '1 '.repeat(40), ''], ['en', '... , .', ''], ['en', '[Music]', ''],
]) check(`limpieza: ${heard.slice(0, 80)}`, f(clean(heard), lang), want);
check('longitud hablada con cifras repetidas', spokenLength('three zero five five five five zero one nine eight'), spokenLength('305-555-0198'));
check('una respuesta de solo cifras compite con la del otro idioma', pickBest([{ lang: 'en', text: '305-555', score: -0.1 }, { lang: 'es', text: 'Trio faife', score: -2 }]).lang, 'en');
check('sin letras ni cifras nunca gana', pickBest([{ lang: 'en', text: '...', score: -0.1 }, { lang: 'es', text: 'Sí', score: -2 }]).lang, 'es');
const t = new Transcript(); t.format = f;
t.setLive('Kilo Delta Sierra four zero', 'en');
check('texto en vivo', `${t.live.text}|${t.live.raw}`, 'KDS40|Kilo Delta Sierra four zero');
const line = t.addPending(1, t.live.raw, 'en'); let events = 0; t.subscribe(() => events++);
t.revise(line, 'Kilo Delta Sierra, four zero', 'en');
check('sin cambios, sin aviso', events, 0);
console.log(bad ? `${bad} fallos` : `${cases.length} frases, la limpieza y las demás comprobaciones, todo correcto`);
process.exit(bad ? 1 : 0);
