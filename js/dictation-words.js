// Palabras con las que se dictan correos, teléfonos y direcciones en inglés y en español. Las usan el reconocimiento
// (js/kroko.js: ventaja al buscar el texto) y la escritura de los datos (js/dictation.js). Sin dependencias.

const w = (t) => t.trim().split(/\s+/);
export const NATO = Object.fromEntries(w('alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa quebec romeo sierra tango uniform victor whiskey x-ray yankee zulu').map((x) => [x, x[0]]));
Object.assign(NATO, { alfa: 'a', juliett: 'j', whisky: 'w', xray: 'x' });
export const PROVIDERS = w('gmail yahoo hotmail outlook icloud aol live msn comcast');
const DIG = { en: w('zero oh one two three four five six seven eight nine double triple'), es: w('cero uno dos tres cuatro cinco seis siete ocho nueve doble triple') };
const TENS = {
  en: w('ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred'),
  es: w('diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve treinta cuarenta cincuenta sesenta setenta ochenta noventa'),
};
// Sin «email», «number» o «teléfono»: se dicen mucho sin que siga ningún dato.
const PLACE = {
  en: w('zip code street avenue road drive lane boulevard court apartment suite unit north south east west dot at underscore dash hyphen'),
  es: w('código postal calle avenida apartamento colonia arroba punto guion guión raya bajo baja'),
};
const DOMAINS = PROVIDERS.flatMap((p) => [p, `${p}.com`]);

function lexicon(list) {
  const words = new Set(list); const prefixes = new Set();
  for (const x of words) for (let i = 1; i <= x.length; i++) prefixes.add(x.slice(0, i));
  return { words, prefixes };
}
export const DICT_WORDS = {
  en: lexicon([...DIG.en, ...TENS.en, ...PLACE.en, ...DOMAINS, ...Object.keys(NATO)]),
  es: lexicon([...DIG.es, ...TENS.es, ...PLACE.es, ...DOMAINS]),
};

// ¿Se está dictando un dato? Señales: se pide o se anuncia (correo, teléfono, dirección, código postal), aparece una
// parte propia de un correo, o van tres o más números o palabras de deletreo seguidas.
const CUE = {
  en: /\b(e-?mails?|phone|(telephone|cell|callback|contact) number|number is|call (me|you|us|him|her) (back )?at|zip|address|i live (at|on)|underscore|at (gmail|yahoo|hotmail|outlook|icloud)|(gmail|yahoo|hotmail|outlook|icloud)\b|dot com|(apartment|suite)\W*$)/,
  es: /(\bcorreos?\b|\be-?mail\b|\btel[eé]fono|\bcelular\b|\bn[uú]mero (es|de)\b|llamar(me|le|lo|la)? al\b|c[oó]digo postal|\bdirecci[oó]n|\bvivo en\b|\barroba|gui[oó]n bajo|raya baja|punto com\b|\b(gmail|yahoo|hotmail|outlook|icloud)\b|\b(apartamento|departamento|n[uú]mero)\W*$)/,
};
const runOf = (list) => new RegExp(`(?:\\b(?:${list.join('|')})\\b[\\s,.-]*){3,}`);
const RUN = { en: runOf([...DIG.en, ...TENS.en, ...Object.keys(NATO)]), es: runOf([...DIG.es, ...TENS.es, 'y']) };
// Se está preguntando por el dato («¿cuál es su correo?», «what was the email…»): la respuesta es otro turno.
const ASK = { en: /\b(what|what's|which|can i (have|get)|may i have|your)\b/, es: /(\bcu[aá]l|\bqu[eé] (correo|n[uú]mero|direcci[oó]n)|\bme (da|das|puede|podr[ií]a)|\bsu\b|\btu\b)/ };
export function isAsking(text, lang) {
  const t = text.toLowerCase();
  return !!ASK[lang] && ASK[lang].test(t) && !RUN[lang].test(t);
}
export function isDictating(text, lang) {
  const t = text.toLowerCase();
  return !!CUE[lang] && (CUE[lang].test(t) || RUN[lang].test(t));
}
