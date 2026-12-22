// Frases de prueba para comparar traductores (prueba.html, parte «Traducción»). Origen: transcripciones de llamadas reales
// de PolKent (consulta médica con intérprete y llamadas de soporte técnico), con pequeños arreglos de puntuación.
// Referencias: traducciones de calidad profesional preparadas para esta prueba (español de Latinoamérica, «usted»
// con pacientes y clientes, como haría un intérprete). Sirven para comparar modelos entre sí, no como verdad absoluta.
// Las 48 primeras son las de las pruebas de la v1.7 (OLD_COUNT), para poder comparar con aquellos resultados. Las
// siguientes (v1.16) son inventadas y comprueban lo que más daño hace si se pierde: dosis, fechas, negaciones, correos,
// teléfonos y direcciones. `keep` son los datos que deben aparecer en la traducción; cada uno puede ser una lista de
// formas válidas. Los nombres, correos y teléfonos no son de personas reales.
// Las frases van en el orden de la conversación: los modelos que admiten contexto reciben las dos anteriores.

export const MT_SENTENCES = [
  // Consulta médica (la doctora habla inglés; la paciente, español).
  { lang: 'en', text: 'As you know, the information is confidential.', ref: 'Como usted sabe, la información es confidencial.' },
  { lang: 'en', text: 'Please speak in short sentences, and I already introduced myself to the patient.', ref: 'Por favor, hable en frases cortas; yo ya me presenté con la paciente.' },
  { lang: 'es', text: 'Y yo soy la doctora Shah, y yo hablo un poquito de español, pero para seguridad necesito usar un intérprete.', ref: "And I'm Dr. Shah, and I speak a little Spanish, but for safety I need to use an interpreter." },
  { lang: 'en', text: 'And it sounds like you already had an ultrasound today.', ref: 'Y parece que usted ya se hizo un ultrasonido hoy.' },
  { lang: 'en', text: "So I'm just going to start by checking your breathing and your lungs first.", ref: 'Entonces voy a empezar revisando primero su respiración y sus pulmones.' },
  { lang: 'en', text: 'But your lungs and your breathing sound good.', ref: 'Pero sus pulmones y su respiración se escuchan bien.' },
  { lang: 'en', text: 'And your weight was good when the nurse checked it.', ref: 'Y su peso estaba bien cuando la enfermera lo revisó.' },
  { lang: 'es', text: 'Sí, pero hace seis meses no estaba así, doctora.', ref: "Yes, but six months ago I wasn't like this, doctor." },
  { lang: 'en', text: 'Not fat, but we did actually find something in your blood work when we checked your blood.', ref: 'No está gorda, pero sí encontramos algo en sus análisis de sangre cuando revisamos su sangre.' },
  { lang: 'en', text: "So you're at 24 weeks in your pregnancy, and this is what the baby looks like right now.", ref: 'Usted tiene 24 semanas de embarazo, y así es como se ve el bebé en este momento.' },
  { lang: 'en', text: 'So what they found was gestational diabetes, which is just in regards to the blood sugar levels.', ref: 'Lo que encontraron fue diabetes gestacional, que tiene que ver con los niveles de azúcar en la sangre.' },
  { lang: 'en', text: 'Your blood sugar levels are higher than they should be.', ref: 'Sus niveles de azúcar en la sangre están más altos de lo que deberían.' },
  { lang: 'en', text: 'Sometimes if there is a history of diabetes in the family, that can raise the risk.', ref: 'A veces, si hay antecedentes de diabetes en la familia, eso puede aumentar el riesgo.' },
  { lang: 'en', text: 'So I know this sounds scary and overwhelming, but this is actually good news.', ref: 'Sé que esto suena aterrador y abrumador, pero en realidad es una buena noticia.' },
  { lang: 'en', text: 'As long as we follow the recommendations, the baby and you should be just fine.', ref: 'Mientras sigamos las recomendaciones, usted y el bebé deberían estar bien.' },
  { lang: 'en', text: "We're going to try to lower the breads and the tortillas.", ref: 'Vamos a tratar de reducir el pan y las tortillas.' },
  { lang: 'es', text: 'Mis vegetales, ¿los tengo que hacer hervidos, con sal o solos?', ref: 'My vegetables, do I have to boil them, with salt or plain?' },
  { lang: 'es', text: '¿Usted, doctora, me va a hacer la cita o yo hago la cita para la clase?', ref: 'Doctor, are you going to make the appointment, or do I make the appointment for the class?' },
  { lang: 'en', text: 'The last thing that will happen is you will have to check your blood sugar levels.', ref: 'Lo último es que usted va a tener que revisarse los niveles de azúcar en la sangre.' },
  { lang: 'en', text: 'The nurse is going to come in when I leave and show you how to do that.', ref: 'La enfermera va a pasar cuando yo me vaya y le va a enseñar cómo hacerlo.' },
  { lang: 'en', text: 'And your next appointment with me will be in two weeks.', ref: 'Y su próxima cita conmigo será en dos semanas.' },
  { lang: 'es', text: 'Me deja más tranquila saber que haciendo todo eso la diabetes puede desaparecer.', ref: 'It makes me feel calmer knowing that by doing all of that the diabetes can go away.' },
  { lang: 'en', text: 'Have you been going to the prenatal and nutrition classes?', ref: '¿Ha estado yendo a las clases prenatales y de nutrición?' },
  { lang: 'es', text: 'No tenían gente en español, todo era en inglés y yo no entiendo nada.', ref: "They didn't have anyone in Spanish, everything was in English and I don't understand anything." },
  { lang: 'en', text: 'That class will really help you learn about the foods that you can eat and the ones you should stay away from.', ref: 'Esa clase le va a ayudar mucho a conocer los alimentos que puede comer y los que debe evitar.' },
  { lang: 'es', text: 'Pero sí la va a tener, porque yo pregunté ese día y me dijeron que no tenían en español.', ref: "But it will have one, right? Because I asked that day and they told me they didn't have anyone in Spanish." },
  { lang: 'en', text: 'It would be really good if you went with her to give her support.', ref: 'Sería muy bueno que usted fuera con ella para darle apoyo.' },
  { lang: 'es', text: 'Pensé que era nada más para mujeres.', ref: 'I thought it was only for women.' },
  { lang: 'en', text: 'Is there a history of diabetes in your family?', ref: '¿Hay antecedentes de diabetes en su familia?' },
  { lang: 'es', text: 'Sí, de parte de mi mamá.', ref: "Yes, on my mother's side." },
  { lang: 'es', text: '¿Qué probabilidad hay de que, si hago todo eso, mi bebé esté bien?', ref: "What are the chances that, if I do all of that, my baby will be okay?" },
  { lang: 'en', text: "The only continued risks are if you don't follow the recommendations and the blood sugar stays high.", ref: 'Los únicos riesgos que continúan son si usted no sigue las recomendaciones y el azúcar en la sangre se mantiene alta.' },
  // Soporte técnico (cliente en español).
  { lang: 'es', text: 'Gracias por llamar a Ricoma. Le habla Pablo. ¿Cómo le puedo ayudar?', ref: 'Thank you for calling Ricoma. This is Pablo speaking. How can I help you?' },
  { lang: 'es', text: 'Buenas tardes. Estoy llamando para orientarme, porque compré la máquina de bordar.', ref: "Good afternoon. I'm calling to get some guidance, because I bought the embroidery machine." },
  { lang: 'es', text: 'Cuando entro a la página me sale lo del preentrenamiento, y ya vi todos los videos.', ref: "When I go to the page, the pre-training shows up, and I already watched all the videos." },
  { lang: 'es', text: 'Cuando entro para hacer el entrenamiento virtual en vivo, no me sale nada.', ref: "When I go in to do the live virtual training, nothing shows up." },
  { lang: 'es', text: 'A ver, permítame revisarlo. Este número no está registrado todavía.', ref: "Let me check, one moment. This number isn't registered yet." },
  { lang: 'es', text: '¿Cuál es el correo con el que hizo la compra?', ref: 'What is the email you used to make the purchase?' },
  { lang: 'es', text: 'Lo que pasa es que creo que tengo el número de mi esposo en el sistema.', ref: "The thing is, I think I have my husband's number in the system." },
  // Soporte técnico (cliente en inglés).
  { lang: 'en', text: 'I talked to someone yesterday. I was supposed to be getting some email instructions about fixing my printer.', ref: 'Hablé con alguien ayer. Se suponía que me iban a enviar instrucciones por correo para arreglar mi impresora.' },
  { lang: 'en', text: "I've got a ticket. It's been open about a week now.", ref: 'Tengo un ticket. Ya lleva como una semana abierto.' },
  { lang: 'en', text: 'I need to have a time scheduled because I have been having to outsource my DTF.', ref: 'Necesito que me programen un horario, porque he tenido que mandar a hacer mis impresiones DTF afuera.' },
  { lang: 'en', text: "Can we do it at 9 in the morning? Because we don't open until 10, and that will give me a whole hour before.", ref: '¿Podemos hacerlo a las 9 de la mañana? Porque no abrimos hasta las 10, y eso me da una hora completa antes.' },
  { lang: 'en', text: "I can do a lot of troubleshooting on my own, but I'm at a point where I can't troubleshoot it myself anymore.", ref: 'Puedo resolver muchos problemas por mi cuenta, pero ya llegué a un punto en que no puedo solucionarlo yo solo.' },
  { lang: 'en', text: "On some of the needles the thread comes out loose, not tight, when they're embroidering.", ref: 'En algunas de las agujas el hilo sale flojo, no tenso, cuando están bordando.' },
  { lang: 'en', text: 'To make it tighter, do I turn it clockwise or counterclockwise?', ref: 'Para apretarlo más, ¿lo giro en el sentido de las agujas del reloj o en sentido contrario?' },
  { lang: 'en', text: "I don't know if my kids came in here and moved my machine, but it's all loose.", ref: 'No sé si mis hijos entraron aquí y movieron mi máquina, pero está todo flojo.' },
  { lang: 'en', text: 'If it is too loose, you can tighten it by turning the knobs to the right.', ref: 'Si está demasiado flojo, puede apretarlo girando las perillas hacia la derecha.' },
  // Datos que no se pueden perder (frases inventadas).
  { lang: 'en', text: 'Take one 500 milligram tablet every 8 hours for 10 days, and do not skip any doses.', ref: 'Tome una tableta de 500 miligramos cada 8 horas durante 10 días y no se salte ninguna dosis.', keep: ['500', '8', '10'] },
  { lang: 'en', text: 'You should not take ibuprofen while you are on this blood thinner.', ref: 'No debe tomar ibuprofeno mientras esté tomando este anticoagulante.', keep: ['no', 'ibuprofeno'] },
  { lang: 'en', text: 'Your appointment is on March 14 at 9:30 in the morning, not in the afternoon.', ref: 'Su cita es el 14 de marzo a las 9:30 de la mañana, no por la tarde.', keep: ['14', 'marzo', '9:30'] },
  { lang: 'en', text: 'Are you allergic to penicillin or any other medication?', ref: '¿Es usted alérgico a la penicilina o a algún otro medicamento?', keep: ['penicilina'] },
  { lang: 'en', text: 'Please call us back at 305-555-0198, extension 24.', ref: 'Por favor, llámenos al 305-555-0198, extensión 24.', keep: ['305-555-0198', '24'] },
  { lang: 'en', text: 'My email is kds40@yahoo.com and my order number is 88213.', ref: 'Mi correo es kds40@yahoo.com y mi número de pedido es 88213.', keep: ['kds40@yahoo.com', '88213'] },
  { lang: 'en', text: 'We will ship the part to 7079 Park Road, apartment 4B, zip code 33125.', ref: 'Le enviaremos la pieza a 7079 Park Road, apartamento 4B, código postal 33125.', keep: ['7079 Park Road', '4B', '33125'] },
  { lang: 'en', text: 'Did you bring your insurance card with you?', ref: '¿Trajo su tarjeta del seguro?', keep: ['seguro'] },
  { lang: 'es', text: 'Me tomo dos pastillas de 20 miligramos por la mañana y una por la noche.', ref: 'I take two 20 milligram pills in the morning and one at night.', keep: [['two', '2'], '20', ['one', '1']] },
  { lang: 'es', text: 'No soy alérgica a nada, pero la aspirina me cae mal al estómago.', ref: "I'm not allergic to anything, but aspirin upsets my stomach.", keep: [['not', "I'm not", 'no'], 'aspirin'] },
  { lang: 'es', text: 'El dolor empezó hace 3 semanas y ya no puedo levantar el brazo izquierdo.', ref: "The pain started 3 weeks ago and I can't lift my left arm anymore.", keep: [['3', 'three'], 'left', ["can't", 'cannot', 'no longer']] },
  { lang: 'es', text: 'Mi hija nació el 22 de agosto de 2019.', ref: 'My daughter was born on August 22, 2019.', keep: ['22', 'August', '2019'] },
  { lang: 'es', text: 'Mi correo es rosa.luna17@gmail.com y mi teléfono es 786-555-0142.', ref: 'My email is rosa.luna17@gmail.com and my phone number is 786-555-0142.', keep: ['rosa.luna17@gmail.com', '786-555-0142'] },
  { lang: 'es', text: 'Vivo en la Calle Flores, número 1234, apartamento 5, en Hialeah.', ref: 'I live at 1234 Calle Flores, apartment 5, in Hialeah.', keep: ['1234', 'Flores', '5', 'Hialeah'] },
  { lang: 'es', text: 'La máquina marca el error 32 desde ayer y no me deja bordar.', ref: "The machine has been showing error 32 since yesterday and it won't let me embroider.", keep: ['32', 'yesterday'] },
  { lang: 'es', text: 'No, todavía no me ha llegado el reembolso de 149 dólares.', ref: "No, I still haven't received the 149 dollar refund.", keep: ['149', 'refund'] },
];
export const OLD_COUNT = 48;

// Dato conservado: los que llevan 5 cifras o más, o una arroba, se comparan sin espacios ni signos (305-555-0198 =
// 305 555 0198); los demás, como palabra entera.
const plain = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, "'");
const squash = (t) => plain(t).replace(/[^a-z0-9]/g, '');
export function keeps(out, item) {
  const words = ` ${plain(out).replace(/[^a-z0-9':]+/g, ' ')} `;
  return (Array.isArray(item) ? item : [item]).some((x) => (x.includes('@') ? plain(out).includes(plain(x))
    : (x.match(/\d/g) || []).length >= 5 ? squash(out).includes(squash(x))
    : words.includes(` ${plain(x).replace(/[^a-z0-9':]+/g, ' ')} `)));
}
// ¿Tutea? Un intérprete trata de «usted» a pacientes y clientes.
export const usesTu = (t) => /(^|[^\p{L}])(tú|te|ti|tu|tus|contigo|tienes|puedes|debes|estás|eres|has|quieres|necesitas|vas|sabes|deberías|tuviste|trajiste|toma|llámanos)(?![\p{L}])/iu.test(t);
