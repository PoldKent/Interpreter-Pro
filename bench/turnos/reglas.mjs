// Reglas de la corrección por turnos completos (js/turns.js), sin modelos: qué frases se juntan, qué correcciones valen,
// qué se conserva cuando Whisper se salta una frase y cómo se reparte el texto entre las líneas.
// Uso: node bench/turnos/reglas.mjs
import { Turns, turnValid, restore, shareText, MAX_S } from '../../js/turns.js';

let bad = 0;
const ok = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want), pass = g === w; if (!pass) bad++; console.log(`${pass ? 'BIEN ' : 'FALLO'} ${name}${pass ? '' : ` — ${g} en vez de ${w}`}`); };
const SR = 16000;
// frases: [inicio, fin, partes o idioma]; devuelve los turnos enviados.
function group(phrases) {
  const sent = [], t = new Turns((x) => sent.push(x));
  phrases.forEach(([from, to, l], i) => {
    const parts = Array.isArray(l) ? l : [{ text: `texto ${i}`, lang: l }];
    t.hear(i, new Float32Array(Math.round((to - from) * SR)).fill(i + 1), from);
    t.final({ segment: i, text: l ? parts.map((p) => p.text).join(' ') : '', lang: parts[0].lang, parts: l ? parts : [] });
  });
  t.close();
  return sent;
}
const brief = (s) => s.map((x) => [x.lang, x.items.map((i) => `${i.seg}.${i.part}`).join(' '), Math.round(x.audio.length / SR * 10) / 10]);

ok('dos frases seguidas del mismo idioma forman un turno', brief(group([[0, 6, 'es'], [6, 10, 'es'], [10, 14, 'en']])), [['es', '0.0 1.0', 10.2]]);
ok('una pausa de más de 3 s cierra el turno', brief(group([[0, 4, 'es'], [8, 10, 'es']])), []);
ok(`ningún turno pasa de ${MAX_S} s`, brief(group([[0, 6, 'es'], [6, 12, 'es'], [12, 18, 'es'], [18, 24, 'es'], [24, 30, 'es']])), [['es', '0.0 1.0 2.0', 18.2], ['es', '3.0 4.0', 12]]);
ok('una frase con dos idiomas aporta a cada turno su parte', brief(group([[0, 4, 'en'], [4, 10, [{ text: 'yes', lang: 'en' }, { text: 'hola', lang: 'es', at: 7.25 }]], [10, 12, 'es']])), [['en', '0.0 1.0', 7.2], ['es', '1.1 2.0', 5]]);
ok('un turno de una frase se repite si se cortó pegado al siguiente', brief(group([[0, 4, 'es'], [4, 8, 'en']])), [['es', '0.0', 4.2]]);
ok('un ruido sin texto no corta el turno', brief(group([[0, 4, 'es'], [4, 4.5, ''], [4.5, 8, 'es']])), [['es', '0.0 2.0', 8]]);
ok('si el reloj vuelve atrás (se reanuda la sesión), empieza otro turno', brief(group([[50, 54, 'es'], [0, 4, 'es']])), []);
const gap = group([[0, 1, 'es'], [2, 3, 'es']])[0].audio;
ok('el audio de cada frase queda en su sitio, con silencio en medio', [gap[100], gap[1.5 * SR], gap[2.5 * SR]], [1, 0, 2]);

const K = 'buenos días señora ya la va a atender la doctora siéntese por favor';
ok('vale una corrección parecida', turnValid(K, 'Buenos días, señora. Ya la va a atender la doctora. Siéntese, por favor.', 'es'), true);
ok('no vale una traducción', turnValid(K, 'Good morning, the doctor will see you now, please have a seat.', 'es'), false);
ok('no vale un texto repetido', turnValid(K, `${K} ${K} ${K}`, 'es'), false);
ok('no vale un texto vacío', turnValid(K, '', 'es'), false);

ok('la frase que Whisper se salta se conserva', restore('Gracias, tengo un dolor fuerte.', 'ya la va a atender la doctora gracias tengo un dolor fuerte'), 'ya la va a atender la doctora Gracias, tengo un dolor fuerte.');
ok('una o dos palabras de más de Kroko no vuelven', restore('Me duele la espalda.', 'este me duele pues la espalda'), 'Me duele la espalda.');
ok('lo que Whisper añade al final por su cuenta se quita', restore('Llevo media hora. Hola, papá. ¿Qué pasa?', 'llevo media hora hola papá'), 'Llevo media hora. Hola, papá.');
ok('una última palabra que Kroko no oyó se conserva', restore('Muchas gracias, doctora.', 'muchas gracias'), 'Muchas gracias, doctora.');
ok('cada línea recibe su parte', shareText('Sí, doctora. El dolor empezó hace seis semanas, sobre todo cuando me levanto.', ['see doctora el dolor empezó hace seis semanas', 'sobre todo cuando me levanto']), ['Sí, doctora. El dolor empezó hace seis semanas,', 'sobre todo cuando me levanto.']);
ok('una palabra partida entre dos líneas no se repite', shareText('Vamos a revisar las recomendaciones.', ['vamos a revi', 'sar las recomendaciones']).join(' '), 'Vamos a revisar las recomendaciones.');
ok('ninguna palabra se pierde al repartir', shareText('uno dos tres cuatro', ['nada', 'que', 'ver']).join(' ').trim(), 'uno dos tres cuatro');
console.log(bad ? `\n${bad} con fallos` : '\nTodo bien');
process.exit(bad ? 1 : 0);
