using System.Diagnostics;
using System.Media;
using Windows.Media.Core;
using Windows.Media.SpeechSynthesis;

namespace PruebaLiveCaptions;

// Una frase de prueba ya sintetizada: su audio y el momento en que empieza y termina cada palabra.
internal sealed class Sentence
{
    public required string Lang;
    public required string Text;
    public required byte[] Wav;
    public double Duration;            // segundos de audio
    public string[] Words = Array.Empty<string>();
    public double[] Start = Array.Empty<double>();
    public double[] End = Array.Empty<double>();
    public bool[] Anchor = Array.Empty<bool>();  // palabras que solo aparecen en esta frase: sirven para reconocerla
    public bool Timed;                 // tiempos de la síntesis (true) o estimados por longitud (false)

    // Índice de la primera palabra que empieza en el segundo t o después.
    public int IndexAt(double t)
    {
        for (int i = 0; i < Words.Length; i++) if (Start[i] >= t - 0.05) return i;
        return Words.Length;
    }

    public string Short => Text.Length > 60 ? Text[..60] + "…" : Text;
}

// Frases de prueba leídas por la síntesis de voz de Windows y reproducidas por los altavoces:
// Live Captions las oye como sonido del sistema. Cada frase se usa una sola vez para que sus palabras
// no se confundan con texto anterior de Live Captions.
internal sealed class Tts
{
    static readonly Dictionary<string, string[]> Texts = new()
    {
        ["en"] = new[]
        {
            "Please tell me when the pain started, whether it gets worse after meals or during the night, and if anything you take at home makes it a little easier to handle.",
            "The nurse will check your blood pressure and your temperature first, and then the doctor will come in to explain the results of the tests you had last month at the hospital.",
            "Have you noticed any swelling in your ankles, shortness of breath when you climb the stairs, or dizziness when you stand up quickly from a chair or from your bed?",
            "We are going to change the dose of your medication starting tomorrow, so please bring all of your bottles and the list of vitamins to the next appointment with us.",
            "Your insurance card is missing from the file, so the receptionist needs a copy of the front and the back before we can schedule the surgery for your knee.",
            "If the fever comes back over the weekend or the cough gets worse, go straight to the emergency room and show them this letter from the clinic with your records.",
            "My daughter usually drives me here on Tuesdays, but today my neighbor brought me because my daughter had to work early this morning at the bakery downtown.",
            "The pharmacy closes early on holidays, so pick up the antibiotics before dinner, take them with plenty of water, and finish the whole box even if you feel better.",
            "Before the operation you must not eat or drink anything after midnight, and someone has to pick you up because you cannot drive home alone.",
            "The specialist wants another scan of your lungs, because the shadow on the last picture could be an old scar or a small infection.",
        },
        ["es"] = new[]
        {
            "Por favor, dígame cuándo empezó el dolor, si empeora después de las comidas o durante la noche, y si algo que toma en casa le ayuda a sentirse un poco mejor.",
            "La enfermera va a tomarle la presión y la temperatura primero, y después la doctora vendrá a explicarle los resultados de los análisis que se hizo el mes pasado en el hospital.",
            "¿Ha notado hinchazón en los tobillos, falta de aire cuando sube las escaleras, o mareos cuando se levanta rápido de una silla o de la cama por la mañana?",
            "Vamos a cambiar la dosis de su medicamento a partir de mañana, así que por favor traiga todos sus frascos y la lista de vitaminas a la próxima cita con nosotros.",
            "Falta su tarjeta del seguro en el expediente, así que la recepcionista necesita una copia del frente y del reverso antes de programar la cirugía de su rodilla.",
            "Si la fiebre regresa durante el fin de semana o la tos empeora, vaya directamente a la sala de emergencias y muéstreles esta carta de la clínica con su historial.",
            "Mi hija normalmente me trae aquí los martes, pero hoy me trajo mi vecina porque mi hija tuvo que trabajar temprano en la panadería del centro.",
            "La farmacia cierra temprano los días feriados, así que recoja los antibióticos antes de la cena, tómelos con bastante agua y termine toda la caja aunque se sienta mejor.",
            "Antes de la operación no debe comer ni beber nada después de la medianoche, y alguien tiene que recogerla porque no podrá manejar sola.",
            "El especialista quiere otra radiografía de sus pulmones, porque la mancha de la última imagen puede ser una cicatriz vieja o una infección pequeña.",
        },
    };

    readonly Report r;
    readonly Dictionary<string, Queue<Sentence>> pool = new();
    readonly Dictionary<string, List<Sentence>> all = new();
    Task? playing;
    SoundPlayer? player;

    public Tts(Report r) { this.r = r; }

    public bool Init()
    {
        try
        {
            var voices = SpeechSynthesizer.AllVoices.ToList();
            r.Detail("Voces de Windows instaladas:");
            foreach (var v in voices) r.Detail($"  {v.DisplayName} ({v.Language})");
            foreach (var lang in new[] { "en", "es" })
            {
                var prefer = lang == "en" ? new[] { "en-US", "en-GB", "en" } : new[] { "es-MX", "es-US", "es-ES", "es" };
                VoiceInformation? voice = null;
                foreach (var p in prefer)
                {
                    voice = voices.FirstOrDefault(v => v.Language.StartsWith(p, StringComparison.OrdinalIgnoreCase));
                    if (voice != null) break;
                }
                if (voice == null) { r.Line($"No hay voz de Windows en {Lang.Name(lang)}."); return false; }
                using var synth = new SpeechSynthesizer { Voice = voice };
                try { synth.Options.IncludeWordBoundaryMetadata = true; } catch { /* Windows sin marcas de palabra */ }
                var list = Texts[lang].Select(t => Synthesize(synth, lang, t)).ToList();
                all[lang] = list;
                pool[lang] = new Queue<Sentence>(list);
                r.Line($"Voz de prueba en {Lang.Name(lang)}: {voice.DisplayName} ({voice.Language}); " +
                       $"{list.Count} frases de {list.Average(s => s.Duration):0.0} s de media" +
                       $"{(list.All(s => s.Timed) ? "" : " (tiempos de palabra estimados)")}.");
            }
        }
        catch (Exception ex) { r.Line("La síntesis de voz no está disponible: " + ex.Message); return false; }

        // Palabras ancla: de cuatro letras o más, poco comunes y presentes en una sola frase de todas.
        var count = new Dictionary<string, int>();
        foreach (var s in all.Values.SelectMany(x => x))
            foreach (var w in s.Words) count[w] = count.GetValueOrDefault(w) + 1;
        foreach (var s in all.Values.SelectMany(x => x))
            s.Anchor = s.Words.Select(w => w.Length >= 4 && !Lang.Common(w) && count[w] == 1).ToArray();
        return true;
    }

    static Sentence Synthesize(SpeechSynthesizer synth, string lang, string text)
    {
        var stream = synth.SynthesizeTextToStreamAsync(text).AsTask().GetAwaiter().GetResult();
        using var ms = new MemoryStream();
        stream.AsStreamForRead().CopyTo(ms);
        var s = new Sentence { Lang = lang, Text = text, Wav = ms.ToArray() };
        s.Duration = WavSeconds(s.Wav);

        var words = new List<string>();
        var start = new List<double>();
        var end = new List<double>();
        try
        {
            foreach (var track in stream.TimedMetadataTracks)
            {
                if (track.Id != "SpeechWord") continue;
                foreach (var cue in track.Cues)
                {
                    if (cue is not SpeechCue sc) continue;
                    var piece = sc.Text;
                    if (string.IsNullOrEmpty(piece) && sc.StartPositionInInput is int a && sc.EndPositionInInput is int b && b >= a && b < text.Length)
                        piece = text.Substring(a, b - a + 1);
                    foreach (var w in Lang.Words(piece ?? ""))
                    {
                        words.Add(w);
                        start.Add(sc.StartTime.TotalSeconds);
                        end.Add((sc.StartTime + sc.Duration).TotalSeconds);
                    }
                }
            }
        }
        catch { words.Clear(); }

        var expected = Lang.Words(text);
        if (words.Count > 0 && words.SequenceEqual(expected))
        {
            s.Timed = true;
            s.Words = words.ToArray();
            s.Start = start.ToArray();
            s.End = end.ToArray();
            return s;
        }

        // Sin marcas de palabra: tiempos repartidos por número de letras (con medio segundo de margen inicial).
        s.Words = expected.ToArray();
        var letters = expected.Sum(w => w.Length + 1.0);
        double t = Math.Min(0.3, s.Duration * 0.05), span = Math.Max(0.1, s.Duration - t - 0.3);
        s.Start = new double[expected.Count];
        s.End = new double[expected.Count];
        for (int i = 0; i < expected.Count; i++)
        {
            s.Start[i] = t;
            t += span * (expected[i].Length + 1) / letters;
            s.End[i] = t;
        }
        return s;
    }

    // Duración de un WAV PCM a partir de su cabecera.
    static double WavSeconds(byte[] wav)
    {
        try
        {
            int byteRate = BitConverter.ToInt32(wav, 28);
            int pos = 12;
            while (pos + 8 <= wav.Length)
            {
                var id = System.Text.Encoding.ASCII.GetString(wav, pos, 4);
                int size = BitConverter.ToInt32(wav, pos + 4);
                if (id == "data") return byteRate > 0 ? Math.Min(size, wav.Length - pos - 8) / (double)byteRate : 0;
                pos += 8 + size + (size & 1);
            }
        }
        catch { /* cabecera inesperada */ }
        return 0;
    }

    public int Left(string lang) => pool.TryGetValue(lang, out var q) ? q.Count : 0;

    // La siguiente frase sin usar del idioma; si se acabaran, se repiten.
    public Sentence Next(string lang)
    {
        if (pool[lang].Count == 0) foreach (var s in all[lang]) pool[lang].Enqueue(s);
        return pool[lang].Dequeue();
    }

    // Reproduce la frase una vez, sin esperar. El reloj devuelto empieza cuando empieza el sonido.
    public Stopwatch Play(Sentence s)
    {
        Wait();
        var clock = new Stopwatch();
        var ready = new ManualResetEventSlim();
        playing = Task.Run(() =>
        {
            try
            {
                var p = new SoundPlayer(new MemoryStream(s.Wav));
                p.Load();
                player = p;
                clock.Start();
                ready.Set();
                p.PlaySync();
            }
            catch { /* sin salida de audio */ }
            finally { if (!clock.IsRunning) clock.Start(); ready.Set(); }
        });
        ready.Wait(5000);
        if (!clock.IsRunning) clock.Start();
        return clock;
    }

    public void Wait()
    {
        try { playing?.Wait(30000); } catch { /* sin salida de audio */ }
        playing = null;
    }

    public void Stop()
    {
        try { player?.Stop(); } catch { /* ya detenido */ }
        Wait();
        player = null;
    }
}
