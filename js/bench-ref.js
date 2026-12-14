// Transcripción de referencia de la prueba de precisión (audio bilingüe médico sintético, piper/sherpa-onnx).
// El mismo audio (audio/referencia-prueba.wav) lo oyen el motor web y Live Captions; aquí está su texto exacto
// para medir la tasa de error de palabra. No editar sin regenerar el audio.
export const REFERENCIA = {
  archivo: 'audio/referencia-prueba.wav',
  sampleRate: 16000,
  segundos: 89.5,
  segments: [
    { lang: 'es', start: 0.0, end: 7.63, text: 'Buenos días, soy su intérprete. Todo lo que diga la doctora se lo traduciré al español, y lo que usted responda se lo diré a ella en inglés.' },
    { lang: 'en', start: 8.08, end: 14.5, text: 'Good morning. Thank you for coming in today. I can see from your chart that you were here last month for the pain in your lower back.' },
    { lang: 'es', start: 14.95, end: 23.46, text: 'Sí, doctora. El dolor empezó hace como seis semanas y ha ido empeorando, sobre todo cuando me levanto por la mañana o después de estar sentado mucho tiempo.' },
    { lang: 'en', start: 23.91, end: 30.43, text: 'I understand. On a scale from one to ten, where ten is the worst pain you can imagine, how would you rate it right now?' },
    { lang: 'es', start: 30.88, end: 36.72, text: 'Ahora mismo estaría como en un siete. Pero por las noches a veces llega a ocho o nueve y casi no puedo dormir.' },
    { lang: 'en', start: 37.17, end: 43.86, text: 'That sounds very uncomfortable. Have you noticed any numbness or tingling that travels down your legs, or any weakness in your feet?' },
    { lang: 'es', start: 44.31, end: 50.77, text: 'Sí, a veces siento un hormigueo que baja por la pierna derecha hasta el pie, y hace unos días sentí que la pierna se me doblaba.' },
    { lang: 'en', start: 51.22, end: 59.57, text: 'Okay. I would like to order an MRI of your spine to get a clearer picture, and in the meantime I will prescribe a stronger anti-inflammatory for the night.' },
    { lang: 'es', start: 60.02, end: 65.63, text: 'Está bien. ¿La resonancia me la hacen aquí mismo o tengo que ir a otro lugar? Y pregunto si el seguro lo cubre.' },
    { lang: 'en', start: 66.08, end: 73.19, text: 'The scan is done at the imaging center across the street. My assistant will call your insurance to confirm coverage before we schedule it.' },
    { lang: 'es', start: 73.64, end: 79.89, text: 'Perfecto, muchas gracias. Una última pregunta: ¿puedo seguir yendo al trabajo o es mejor que descanse unos días?' },
    { lang: 'en', start: 80.34, end: 89.05, text: 'Try to avoid heavy lifting and take short walks every hour. If the pain becomes severe or you lose control of your bladder, go to the emergency room immediately.' },
  ],
};
