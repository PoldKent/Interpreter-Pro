// Traducción correcta de cada frase de los audios de prueba (js/bench-ref.js), en el mismo orden, para puntuar lo que de
// verdad lee la persona: la traducción de lo que se oyó, con los errores de los subtítulos incluidos. Preparadas para
// esta prueba (español de Latinoamérica, de «usted»): sirven para comparar versiones, no como verdad absoluta.
export const TRADUCCION = {
  estandar: [
    "Good morning, I am your interpreter. Everything the doctor says I will translate into Spanish for you, and what you answer I will tell her in English.",
    'Buenos días. Gracias por venir hoy. Veo en su expediente que estuvo aquí el mes pasado por el dolor en la parte baja de la espalda.',
    'Yes, doctor. The pain started about six weeks ago and it has been getting worse, especially when I get up in the morning or after sitting for a long time.',
    'Entiendo. En una escala del uno al diez, donde diez es el peor dolor que pueda imaginar, ¿cómo lo calificaría en este momento?',
    "Right now it would be about a seven. But at night it sometimes gets to eight or nine and I can hardly sleep.",
    'Eso suena muy incómodo. ¿Ha notado entumecimiento u hormigueo que le baje por las piernas, o debilidad en los pies?',
    'Yes, sometimes I feel a tingling that goes down my right leg to my foot, and a few days ago I felt my leg giving way.',
    'Bien. Quisiera pedir una resonancia magnética de su columna para verla con más claridad, y mientras tanto le recetaré un antiinflamatorio más fuerte para la noche.',
    "All right. Do they do the MRI right here or do I have to go somewhere else? And I would like to know if the insurance covers it.",
    'El estudio se hace en el centro de imágenes al otro lado de la calle. Mi asistente llamará a su seguro para confirmar la cobertura antes de programarlo.',
    'Perfect, thank you very much. One last question: can I keep going to work or is it better to rest for a few days?',
    'Trate de no levantar cosas pesadas y camine un poco cada hora. Si el dolor se vuelve intenso o pierde el control de la vejiga, vaya a la sala de emergencias de inmediato.',
  ],
  exigente: [
    '¿Señor Ramírez? El doctor lo va a atender ahora. Por favor, siéntese en la camilla.',
    'Mister Ramírez, the doctor will see you now. Please have a seat on the bed.',
    'Thank you. I came because since last night I have had a strong pain in my chest.',
    'Gracias. Vine porque desde anoche tengo un dolor fuerte en el pecho.',
    '¿Cuándo empezó exactamente el dolor, y se le extiende al brazo, a la mandíbula o a la espalda?',
    'When exactly did the pain start, and does it spread to your arm, your jaw or your back?',
    'It started around eleven at night. It goes to my left arm and I am short of breath.',
    'Empezó como a las once de la noche. Se me va al brazo izquierdo y me falta el aire.',
    'Bien.',
    '¿Tiene diabetes, presión alta o algún problema del corazón que usted sepa?',
    'Do you have diabetes, high blood pressure, or any heart problems that you know of?',
    'Yes, I have had diabetes for twelve years and I take metformin twice a day.',
    'Sí, tengo diabetes desde hace doce años y tomo metformina dos veces al día.',
    '¿Alguna alergia a medicamentos?',
    'Are you allergic to any medication?',
    'To penicillin. I get hives.',
    'A la penicilina. Me salen ronchas.',
    'Doctor, tiene la presión alta y su frecuencia cardíaca está por encima de cien.',
    'Gracias. Vamos a hacerle un electrocardiograma y a sacarle sangre de inmediato.',
    'We are going to do an electrocardiogram and draw some blood right away.',
    'Is it a heart attack? My father died of a heart attack when he was fifty five years old.',
    '¿Es un infarto? Mi padre murió de un infarto cuando tenía cincuenta y cinco años.',
    'Es demasiado pronto para saberlo. Las pruebas nos lo dirán en unos veinte minutos.',
    'It is still too early to know. The tests will tell us in about twenty minutes.',
    'Mientras tanto, mastique esta aspirina y no se la trague entera.',
    'In the meantime, chew this aspirin and do not swallow it whole.',
    'All right.',
    'Can I call my daughter? She speaks English better than I do.',
    '¿Puedo llamar a mi hija? Ella habla inglés mejor que yo.',
    'Por supuesto. Póngala en altavoz para que todos podamos escucharla.',
    'Of course. Put her on speaker so we can all hear her.',
    'Hi, Dad. What happened to you? I am driving, I will be there in half an hour.',
    'Hola, papá. ¿Qué te pasó? Estoy manejando, llego en media hora.',
    'Hola, habla el doctor Miller. ¿Su padre toma algún otro medicamento además de la metformina?',
    'Hello, this is Doctor Miller. Does your father take any other medicines besides metformin?',
    'Yes, he takes losartan for his blood pressure and a pill for cholesterol, I think it is atorvastatin.',
    'Sí, toma losartán para la presión y una pastilla para el colesterol, creo que es atorvastatina.',
    'Eso ayuda mucho.',
    '¿Ha tenido alguna cirugía?',
    'Has he ever had surgery?',
    'His gallbladder, about eight years ago, at San José Hospital.',
    'De la vesícula, hace como ocho años, en el hospital San José.',
    'Doctor, el electrocardiograma está listo.',
    'Hay algunos cambios. Necesitamos dejarlo aquí esta noche y llamar al cardiólogo.',
    'There are some changes. We need to keep him here tonight and call the cardiologist.',
    'Oh my God. Tell him not to worry, that I am on my way.',
    'Ay, Dios mío. Dígale que no se preocupe, que ya voy en camino.',
    'Thank you, doctor. Thank you all very much.',
    'Gracias, doctor. Muchas gracias a todos.',
  ],
};

// Precisión (chrF, 0 a 100) de la traducción de una llamada: lines [{ lang, text }] son las traducciones, con el idioma en
// que se habló. Se compara todo lo dicho en cada idioma, sin depender de dónde se cortó cada frase.
export function callScore(prueba, segments, lines, chrf) {
  const ref = TRADUCCION[prueba];
  if (!ref || ref.length !== segments.length) return null;
  let sum = 0, n = 0;
  for (const lang of ['en', 'es']) {
    const want = ref.filter((_, i) => segments[i].lang === lang).join(' ');
    if (!want) continue;
    sum += chrf(lines.filter((l) => l.lang === lang).map((l) => l.text).join(' '), want) * want.length; n += want.length;
  }
  return n ? sum / n : null;
}
