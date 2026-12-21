// Frases de prueba para comparar traductores (prueba-traduccion.html). Origen: transcripciones de llamadas reales
// de PolKent (consulta médica con intérprete y llamadas de soporte técnico), con pequeños arreglos de puntuación.
// Referencias: traducciones de calidad profesional preparadas para esta prueba (español de Latinoamérica, «usted»
// con pacientes y clientes, como haría un intérprete). Sirven para comparar modelos entre sí, no como verdad absoluta.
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
];
