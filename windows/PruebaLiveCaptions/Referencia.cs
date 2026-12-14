// Transcripción de referencia de la prueba de precisión, idéntica a js/bench-ref.js y al audio
// referencia-prueba.wav (recurso incrustado). Generado; no editar sin regenerar el audio.
namespace PruebaLiveCaptions;

internal static class Referencia
{
    public const int SampleRate = 16000;
    public const double Segundos = 89.5;
    public static readonly (string Lang, string Text)[] Segmentos =
    {
        ("es", "Buenos días, soy su intérprete. Todo lo que diga la doctora se lo traduciré al español, y lo que usted responda se lo diré a ella en inglés."),
        ("en", "Good morning. Thank you for coming in today. I can see from your chart that you were here last month for the pain in your lower back."),
        ("es", "Sí, doctora. El dolor empezó hace como seis semanas y ha ido empeorando, sobre todo cuando me levanto por la mañana o después de estar sentado mucho tiempo."),
        ("en", "I understand. On a scale from one to ten, where ten is the worst pain you can imagine, how would you rate it right now?"),
        ("es", "Ahora mismo estaría como en un siete. Pero por las noches a veces llega a ocho o nueve y casi no puedo dormir."),
        ("en", "That sounds very uncomfortable. Have you noticed any numbness or tingling that travels down your legs, or any weakness in your feet?"),
        ("es", "Sí, a veces siento un hormigueo que baja por la pierna derecha hasta el pie, y hace unos días sentí que la pierna se me doblaba."),
        ("en", "Okay. I would like to order an MRI of your spine to get a clearer picture, and in the meantime I will prescribe a stronger anti-inflammatory for the night."),
        ("es", "Está bien. ¿La resonancia me la hacen aquí mismo o tengo que ir a otro lugar? Y pregunto si el seguro lo cubre."),
        ("en", "The scan is done at the imaging center across the street. My assistant will call your insurance to confirm coverage before we schedule it."),
        ("es", "Perfecto, muchas gracias. Una última pregunta: ¿puedo seguir yendo al trabajo o es mejor que descanse unos días?"),
        ("en", "Try to avoid heavy lifting and take short walks every hour. If the pain becomes severe or you lose control of your bladder, go to the emergency room immediately."),
    };
}
