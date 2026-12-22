// En qué idioma está escrito un texto: inglés o español. Sin estado y sin modelos.
// El modelo de español de Kroko escribe bastante bien el inglés, sobre todo con acento hispano («Thank you for calling
// Ricoma»), y Whisper puede escribir en inglés una frase que se le pidió en español. Que un texto venga del modelo de
// español no significa que esté en español: hay que mirar lo que dice.
//
// Solo palabras que no existen en el otro idioma o que en él son raras. Fuera a propósito: a, me, no, he, has, son,
// sin, come, once, dice, sale, van, vas, actual, normal, final, total, doctor, hotel, idea, real, control, formal…
const fold = (t) => t.toLowerCase().replace(/[’`]/g, "'").normalize('NFD').replace(/[̀-ͯ]/g, '');
const EN = new Set((`the and you to i it that is of for this on my your have what we be can was with so do in not are but just yes yeah yep yup hello hey hi right
she they them their there these those then than will would could should might must about know if at all one two three four five six seven eight nine ten
get got go going gone goes come coming let's lets thank thanks please sorry sure good great fine nice well now today tomorrow yesterday morning afternoon evening night
who where when why which how because from into out up down over under again back here some any every each other another only also too very much many more most less
like want need help see look looking think thought tell told say said saying talk speak speaking call called calling callback phone number name email address account
order machine paper printer software request team customer service support website portal card credit charge charged charging month months week weeks year years day days
hour hours minute minutes time times first last next before after still never always maybe around through between during without within
make made making take took taking give gave given put use used using work working works try trying tried send sent sending wait waiting hold holding find found
check checking show showing start started stop open close buy bought pay paid paying cancel cancelled money price free new old big small little long short high low
people person man woman child children mother father mom dad brother sister wife husband friend home house room office school job
doctor's pain feel feeling head heart chest leg legs foot feet hand hands arm blood pressure weight medicine pills nurse appointment hospital's taking water food eat drink sleep
i'm i'll i've i'd you're you'll you've it's that's there's what's he's she's we're we'll we've they're don't doesn't didn't can't couldn't won't wouldn't isn't aren't wasn't haven't
his her him our us its as by or an been being had did does done were am off own same something anything nothing everything someone anyone everybody really actually probably
question questions problem problems issue issues left tight tighten loose loosen turn run running test needle thread way thing things lot able already yet kind of sounds sound
english spanish okay's appreciate welcome bye goodbye person's street road avenue zip code apartment`).split(/\s+/));
const ES = new Set(fold(`el la los las lo un una unos unas y o de del al que en por para con es se le les su sus mi mis tu tus yo ella ellos ellas nosotros usted ustedes
como pero si mas muy ya hay esta este esto estos estas eso esa ese esos esas aqui ahi alli alla ahora hoy ayer mañana noche tarde tardes dias dia buenos buenas bueno buena bien mal
gracias hola adios favor claro vale entonces porque tambien tampoco cuando donde quien cual cuanto cuanta cuantos cuantas nada algo alguien nadie todo toda todos todas otro otra otros otras
estoy estas estamos estan estaba estaban soy eres somos fue fueron era eran ser estar tengo tiene tienes tienen tenemos tenia hace hacer hago hizo hecho puedo puede puedes pueden poder podemos
quiero quiere quieres quieren necesito necesita voy vamos ir vino viene decir digo dijo dime digame saber sabe creo cree ver veo mire mira llamar llama llamo llamada llamando ayudar ayuda ayudarle
habla hablar hablo hablando espere esperar momento numero nombre correo direccion cuenta pedido maquina papel impresora equipo cliente servicio pagina tarjeta cobro cobrar cobraron pago pagar dinero precio
mes meses semana semanas año años hora horas minuto minutos vez veces primero primera segundo segunda ultimo ultima siguiente antes despues siempre nunca casi hasta desde sobre entre sin
uno dos tres cuatro cinco seis siete ocho nueve diez cien mil nuevo nueva grande pequeño poco poca mucho mucha muchos muchas menos mejor peor
señor señora hijo hija hijos madre padre mama papa hermano hermana esposo esposa casa trabajo oficina escuela
dolor duele siento siente cabeza corazon pecho pierna piernas pie pies mano manos brazo sangre presion peso medicina pastillas enfermera cita agua comida comer dormir
verdad asi pues mismo misma solo tan tanto cada ni nos ingles español calle avenida codigo arroba punto guion`).split(/\s+/));
// Una palabra en las dos listas no dice nada.
for (const w of [...EN]) if (ES.has(w)) { EN.delete(w); ES.delete(w); }
// Formas que casi solo tiene un idioma, para las palabras que no están en las listas. Valen menos que una palabra
// conocida: un nombre propio o un texto mal oído también puede tenerlas.
const EN_SHAPE = /'(?:s|t|ll|re|ve|m|d)$|ing$|ght|th|sh|wh|ck|oo|ee|[bcdfghjkmpqtvw]$|[bcdfghjklmnpqrstvw]y$|tion|w|k/;
const ES_SHAPE = /ñ|cion$|ciones$|mente$|[aei]ndo$|[ai]d[oa]s?$|amos$|emos$|[aei]rlo$|[aei]rle$|aba[ns]?$|ieron$|aron$|[^s]s[ií]on$/;
const SHAPE = 0.5;
const CLEAR = 0.3; // media por palabra a partir de la cual el idioma de un texto es claro

// > 0 inglés, < 0 español: suma de lo que indica cada palabra. n = palabras miradas.
export function langEvidence(text) {
  const raw = (text || '').toLowerCase().replace(/[’`]/g, "'").match(/[a-zà-ÿ']+/g) || [];
  let sum = 0, n = 0;
  for (const r of raw) {
    const w = fold(r).replace(/^'+|'+$/g, '');
    if (!w) continue;
    n++;
    if (EN.has(w)) sum++;
    else if (ES.has(w) || /[ñáéíóú]/.test(r)) sum--;
    else if (w.length > 3) sum += ES_SHAPE.test(w) ? -SHAPE : EN_SHAPE.test(w) ? SHAPE : 0;
  }
  return { sum, n, mean: n ? sum / n : 0 };
}

// Idioma con el que se muestra un texto: el que se le asignó, salvo que el propio texto esté claramente en el otro.
export function labelFor(text, lang) {
  const { sum, mean } = langEvidence(text);
  if (sum >= 1 && mean >= CLEAR) return 'en';
  if (sum <= -1 && mean <= -CLEAR) return 'es';
  return lang;
}


// Kroko dejó la frase en español y Whisper oyó inglés y la escribió en inglés. Vale la de Whisper si lo que escribió
// Kroko no es español claro («Gracia Pablo, coling Fum Ricoma»: inglés con acento oído como español). Con español
// claro, la de Whisper sería una traducción.
export function accentedEnglish(kroko, whisper) {
  return labelFor(whisper, 'es') === 'en' && langEvidence(kroko).mean > -CLEAR;
}
