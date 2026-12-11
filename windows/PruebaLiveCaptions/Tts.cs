using System.Media;
using Windows.Media.SpeechSynthesis;

namespace PruebaLiveCaptions;

// Frases de prueba leídas en voz alta por la síntesis de voz de Windows y reproducidas por los altavoces:
// Live Captions las oye como sonido del sistema. Si falta la voz de un idioma, se pide reproducir un audio a mano.
internal sealed class Tts
{
    static readonly Dictionary<string, string> Sentences = new()
    {
        ["en"] = "Good morning, this is a test of live captions. The patient is feeling much better today, " +
                 "and the doctor will see her again next week. Thank you very much, have a good day.",
        ["es"] = "Buenos días, esta es una prueba de subtítulos en vivo. La paciente se siente mucho mejor hoy, " +
                 "y el médico la verá otra vez la próxima semana. Muchas gracias, que tenga un buen día.",
    };

    readonly Report r;
    readonly Dictionary<string, byte[]> wav = new();
    CancellationTokenSource? cts;
    Task? loop;
    SoundPlayer? player;
    public string? Playing { get; private set; }
    public bool Manual { get; private set; }

    public Tts(Report r) { this.r = r; }

    public void Init()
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
                if (voice == null) { r.Line($"No hay voz de Windows en {Lang.Name(lang)}; se le pedirá reproducir un audio."); continue; }
                using var synth = new SpeechSynthesizer { Voice = voice };
                var stream = synth.SynthesizeTextToStreamAsync(Sentences[lang]).AsTask().GetAwaiter().GetResult();
                using var ms = new MemoryStream();
                stream.AsStreamForRead().CopyTo(ms);
                wav[lang] = ms.ToArray();
                r.Line($"Voz de prueba en {Lang.Name(lang)}: {voice.DisplayName} ({voice.Language}).");
            }
        }
        catch (Exception ex) { r.Line("La síntesis de voz no está disponible: " + ex.Message); }
    }

    public bool Has(string lang) => wav.ContainsKey(lang);

    public string Summary() => $"inglés {(Has("en") ? "sí" : "no")}, español {(Has("es") ? "sí" : "no")}";

    // Empieza a sonar en bucle. Sin voz, pide al usuario que reproduzca un audio en ese idioma.
    public void Start(string lang)
    {
        Stop();
        Playing = lang;
        if (!Has(lang))
        {
            Manual = true;
            Console.ForegroundColor = ConsoleColor.Yellow;
            Console.WriteLine($"   Reproduzca ahora, sin detenerlo, un audio o video en {Lang.Name(lang)} con el volumen audible, y pulse Enter.");
            Console.ResetColor();
            Console.ReadLine();
            return;
        }
        Manual = false;
        var data = wav[lang];
        cts = new CancellationTokenSource();
        var token = cts.Token;
        loop = Task.Run(() =>
        {
            while (!token.IsCancellationRequested)
            {
                try
                {
                    using var p = new SoundPlayer(new MemoryStream(data));
                    player = p;
                    p.PlaySync();
                }
                catch { /* sin salida de audio */ }
                if (!token.IsCancellationRequested) Thread.Sleep(400);
            }
        }, token);
    }

    public void Stop()
    {
        if (Playing != null && Manual)
        {
            Console.ForegroundColor = ConsoleColor.Yellow;
            Console.WriteLine("   Ya puede detener el audio.");
            Console.ResetColor();
        }
        Playing = null;
        if (cts == null) return;
        cts.Cancel();
        try { player?.Stop(); } catch { /* ya detenido */ }
        try { loop?.Wait(3000); } catch { /* cancelado */ }
        cts = null; loop = null; player = null;
    }
}
