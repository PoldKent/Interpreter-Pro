// Prueba de los retoques ligeros de la traducción (js/formal-es.js): «tú» → «usted» y cifras que no se pierden.
// Las traducciones con «tú» son las que dieron Firefox Translations y el traductor de Chrome, más casos inventados.
// Uso: node bench/traduccion/usted.mjs
import { formal, keepData, polish } from '../../js/formal-es.js';

let good = 0, bad = 0;
const is = (name, got, want) => { if (got === want) good++; else { bad++; console.log(`FALLO ${name}\n   sale:   ${got}\n   espera: ${want}`); } };

// [inglés, traducción rápida, con «usted»]
const FORMAL = [
  // Traductor de Chrome
  ['And it sounds like you already had an ultrasound today.', 'Y parece que ya te hiciste un ultrasonido hoy.', 'Y parece que ya se hizo un ultrasonido hoy.'],
  ['So I\'m just going to start by checking your breathing and your lungs first.', 'Así que solo voy a comenzar revisando tu respiración y tus pulmones primero.', 'Así que solo voy a comenzar revisando su respiración y sus pulmones primero.'],
  ['And your weight was good when the nurse checked it.', 'Y tu peso era bueno cuando la enfermera lo revisó.', 'Y su peso era bueno cuando la enfermera lo revisó.'],
  ['So you\'re at 24 weeks in your pregnancy.', 'Así que estás en las 24 semanas de tu embarazo.', 'Así que está en las 24 semanas de su embarazo.'],
  ['As long as we follow the recommendations, the baby and you should be just fine.', 'Mientras sigamos las recomendaciones, el bebé y tú deberían estar bien.', 'Mientras sigamos las recomendaciones, el bebé y usted deberían estar bien.'],
  ['The nurse is going to come in when I leave and show you how to do that.', 'La enfermera va a entrar cuando me vaya y te muestre cómo hacerlo.', 'La enfermera va a entrar cuando me vaya y le muestre cómo hacerlo.'],
  ['Have you been going to the prenatal and nutrition classes?', '¿Has estado yendo a las clases de Prenatal y Nutrición?', '¿Ha estado yendo a las clases de Prenatal y Nutrición?'],
  ['It would be really good if you went with her to give her support.', 'Sería muy bueno que fueras con ella para darle apoyo.', 'Sería muy bueno que fuera con ella para darle apoyo.'],
  ['The only continued risks are if you don\'t follow the recommendations.', 'Los únicos riesgos continuos son si no sigues las recomendaciones.', 'Los únicos riesgos continuos son si no sigue las recomendaciones.'],
  ['Did you bring your insurance card with you?', '¿Trajiste tu tarjeta de seguro contigo?', '¿Trajo su tarjeta de seguro con usted?'],
  // Firefox Translations
  ['When did you start feeling sick?', '¿Cuándo empezaste a sentirte enfermo?', '¿Cuándo empezó a sentirse enfermo?'],
  ['I\'m going to help you with that.', 'Voy a ayudarte con eso.', 'Voy a ayudarle con eso.'],
  ['You can sit here while you wait for the doctor.', 'Puedes sentarte aquí mientras esperas al médico.', 'Puede sentarse aquí mientras espera al médico.'],
  ['You must sign here before you leave.', 'Debes firmar aquí antes de irte.', 'Debe firmar aquí antes de irse.'],
  ['When you get home, call us.', 'Cuando llegues a casa, llamanos.', 'Cuando llegue a casa, llámenos.'],
  ['I sent you the link yesterday, did you see it?', 'Te envié el enlace ayer, ¿lo viste?', 'Le envié el enlace ayer, ¿lo vio?'],
  ['Hold on, let me check that for you.', 'Espera, déjame comprobar eso por ti.', 'Espere, déjeme comprobar eso por usted.'],
  ['Give me your phone number, please.', 'Dame tu número de teléfono, por favor.', 'Deme su número de teléfono, por favor.'],
  ['Turn around and bend your knees.', 'Date la vuelta y dobla las rodillas.', 'Dese la vuelta y doble las rodillas.'],
  ['When you finish, save the file.', 'Cuando termines, guarda el archivo.', 'Cuando termine, guarde el archivo.'],
  ['Relax your arm, please.', 'Relaja tu brazo, por favor.', 'Relaje su brazo, por favor.'],
  ['Keep your leg elevated.', 'Mantén la pierna elevada.', 'Mantenga la pierna elevada.'],
  ['Do you have someone who can drive you home?', '¿Tienes a alguien que pueda llevarte a casa?', '¿Tiene a alguien que pueda llevarle a casa?'],
  ['You asked me about the warranty.', 'Me preguntaste sobre la garantía.', 'Me preguntó sobre la garantía.'],
  ['How much do you weigh?', '¿Cuánto pesas?', '¿Cuánto pesa?'],
  ['Did you fall?', '¿Te caíste?', '¿Se cayó?'],
  ['Don\'t worry, I\'m here with you.', 'No te preocupes, estoy aquí contigo.', 'No se preocupe, estoy aquí con usted.'],
  ['Tell me where it hurts.', 'Dime dónde te duele.', 'Dígame dónde le duele.'],
  ['I will send it to you.', 'Te lo voy a enviar.', 'Se lo voy a enviar.'],
  ['Send it to me.', 'Envíamelo.', 'Envíemelo.'],
];
for (const [en, tu, usted] of FORMAL) is(en, formal(tu, en), usted);

// No se tocan: ya están en «usted», son nombres o hablan de otra persona.
const SAME = [
  ['You need more tests and your accounts are ready.', 'Necesita más pruebas y sus cuentas están listas.'],
  ['Take two pills every 8 hours.', 'Tome dos pastillas cada 8 horas.'],
  ['Do you have questions about the recipes?', '¿Tiene preguntas sobre las recetas?'],
  ['He takes a pill at night, and you?', 'Toma una pastilla por la noche, ¿y usted?'],
  ['Follow the steps to understand the information.', 'Siga los pasos para entender la información.'],
  ['To understand it, read the manual.', 'Para entenderlo, lea el manual.'],
  ['Your bills and purchases of the last three months.', 'Sus facturas y compras de los últimos tres meses.'],
  ['The parts on the streets, the sales and the vaccines.', 'Las partes de las calles, las ventas y las vacunas.'],
  ['Do you take insulin?', '¿Toma insulina?'],
  ['Send it to tus.datos@correo.com, please.', 'Envíelo a tus.datos@correo.com, por favor.'],
  ['The Andes, Tomas and Mrs. Casas called you.', 'Los Andes, Tomas y la señora Casas le llamaron.'],
  ['The sad joke is part of the contrast.', 'El chiste triste es parte del contraste.'],
  ['Put the tomato in the bag.', 'Tomate en la bolsa.'],
];
for (const [en, es] of SAME) is(en, polish(es, en, 'en'), es);
for (const [en, , usted] of FORMAL) is(`${en} (otra vez)`, formal(usted, en), usted);

// [original, traducción, lo que debe salir]
const DATA = [
  ['Please call us back at 305-555-0198, extension 24.', 'Llámenos al 305-55-0198, extensión 24.', 'Llámenos al 305-555-0198, extensión 24.'],
  ['My email is kds40@yahoo.com', 'Mi correo es kds4@yahoo.com', 'Mi correo es kds40@yahoo.com'],
  ['Code 33125 and 33126', 'Código 3315 y 33126', 'Código 33125 y 33126'],
  ['The total is 12500 dollars.', 'El total es 12.500 dólares.', 'El total es 12.500 dólares.'],
  ['Your appointment is at 2 PM on 4/3/2026.', 'Su cita es a las 14:00 el 3/4/2026.', 'Su cita es a las 14:00 el 3/4/2026.'],
  ['You paid 1500 in 2019', 'Pagó 1500 en 2019', 'Pagó 1500 en 2019'],
  ['Call 305-555-0198', 'Llame', 'Llame'],
];
for (const [src, out, want] of DATA) is(src, keepData(out, src), want);
is('español → inglés: no se cambia el texto', polish('Tell him tu casa, 786-555-142.', 'Dígale tu casa, 786-555-0142.', 'es'), 'Tell him tu casa, 786-555-0142.');

for (let i = 0; i < 200; i++) for (const [en, tu] of FORMAL) polish(tu, en, 'en');
const t = performance.now();
for (let i = 0; i < 200; i++) for (const [en, tu] of FORMAL) polish(tu, en, 'en');
console.log(`${((performance.now() - t) / (200 * FORMAL.length)).toFixed(3)} ms por frase`);
console.log(`${good} bien, ${bad} mal`);
process.exit(bad ? 1 : 0);
