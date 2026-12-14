using System.Diagnostics;
using System.Media;
using System.Reflection;

namespace PruebaLiveCaptions;

// Modo precisión: reproduce en voz alta el mismo audio de referencia que mide la página web y puntúa la
// transcripción de Live Captions (tasa de error de palabra), por idioma. Live Captions reconoce un idioma por
// vez, así que el audio se reproduce una vez con Live Captions en inglés y otra en español, y cada idioma se
// puntúa sobre los segmentos de referencia de ese idioma. El resultado es comparable con el del motor web.
internal sealed class Precision
{
    readonly Report r;
    readonly bool ask;
    string? origLang;
    readonly Dictionary<string, string> code = new() { ["en"] = "en-US", ["es"] = "es-MX" };

    public Precision(Report r, bool ask) { this.r = r; this.ask = ask; }

    public int Run()
    {
        Console.WriteLine($"Interpreter Pro · Prueba de precisión de Live Captions (versión {Report.Version})");
        Console.WriteLine();
        Console.WriteLine("Reproduce un audio de prueba (inglés y español, unos 90 segundos cada pasada) y mide la");
        Console.WriteLine("precisión de Live Captions. Hágalo en el mismo equipo donde ejecutó la página web de la prueba,");
        Console.WriteLine("con el volumen audible y sin otros sonidos. Dura unos 4 minutos.");
        Console.WriteLine();
        if (!File.Exists(Lc.ExePath)) { r.Result("Live Captions", "no existe en este equipo; esta prueba necesita Windows 11"); return 3; }
        if (ask)
        {
            Console.Write("Live Captions se abrirá y cerrará varias veces. ¿Continuar? [S/n] ");
            var s = (Console.ReadLine() ?? "").Trim().ToLowerInvariant();
            if (!(s == "" || s.StartsWith('s') || s.StartsWith('y'))) return 2;
        }

        r.Title("Equipo");
        try
        {
            using var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
            r.Result("Windows", $"compilación {k?.GetValue("CurrentBuild")}.{k?.GetValue("UBR")} ({k?.GetValue("DisplayVersion")})");
            var exe = Lc.ExePath;
            r.Result("LiveCaptions.exe", FileVersionInfo.GetVersionInfo(exe).FileVersion ?? "?");
        }
        catch { /* sin acceso */ }

        origLang = Lc.ReadLanguage();
        byte[] wav;
        try { wav = LoadAudio(); }
        catch (Exception ex) { r.Result("Audio de prueba", "no se pudo cargar: " + ex.Message); return 4; }
        r.Line($"Audio de referencia: {Referencia.Segundos:0} s, {Referencia.Segmentos.Length} intervenciones.");

        // Una sola Live Captions reconoce un idioma a la vez, así que no puede captar una conversación bilingüe: en
        // inglés pierde el español y al revés. Por eso cada pasada se puntúa sobre TODA la conversación (los dos
        // idiomas), igual que el motor web, y así la comparación es directa: el motor web, bilingüe, debería ganar.
        var refFull = string.Join(" ", Referencia.Segmentos.Select(s => s.Text));
        var byLang = new Dictionary<string, Wer.Result>();
        var refByLang = new Dictionary<string, Wer.Result>();
        foreach (var lang in new[] { "en", "es" })
        {
            r.Title($"Live Captions en {Lang.Name(lang)}");
            var full = Measure(lang, wav);
            if (full == null) { r.Result($"Live Captions · {Lang.Name(lang)}", "no se pudo preparar Live Captions en este idioma"); continue; }
            var res = Wer.Score(refFull, full);
            byLang[lang] = res;
            // Solo como referencia: precisión sobre las frases de ESE idioma (sin contar lo que dijo el otro).
            var refOwn = string.Join(" ", Referencia.Segmentos.Where(s => s.Lang == lang).Select(s => s.Text));
            refByLang[lang] = Wer.Score(refOwn, full);
            r.Result($"Live Captions en {Lang.Name(lang)} · toda la conversación", $"{Wer.Pct(res.Rate)} ({res.Dist} errores en {res.RefWords} palabras)");
            r.Detail($"   (solo frases en {Lang.Name(lang)}: {Wer.Pct(refByLang[lang].Rate)})");
            r.Detail($"   Transcripción de Live Captions en {Lang.Name(lang)}: «{full}»");
        }

        if (byLang.Count == 2)
        {
            var mejor = byLang["en"].Rate <= byLang["es"].Rate ? "en" : "es";
            r.Result("Live Captions · mejor de las dos (toda la conversación)", $"{Wer.Pct(byLang[mejor].Rate)} (en {Lang.Name(mejor)})");
            r.Result("Para el informe", $"Live Captions sobre toda la conversación: inglés {Wer.Pct(byLang["en"].Rate)}, español {Wer.Pct(byLang["es"].Rate)}, mejor {Wer.Pct(byLang[mejor].Rate)}");
            r.Line("Una sola Live Captions solo transcribe un idioma, así que pierde la mitad de la conversación. El motor web reconoce inglés y español a la vez.");
        }

        Cleanup();
        return 0;
    }

    static byte[] LoadAudio()
    {
        var asm = Assembly.GetExecutingAssembly();
        var name = asm.GetManifestResourceNames().FirstOrDefault(n => n.EndsWith("referencia-prueba.wav", StringComparison.OrdinalIgnoreCase))
            ?? throw new FileNotFoundException("falta el audio incrustado");
        using var s = asm.GetManifestResourceStream(name)!;
        using var ms = new MemoryStream();
        s.CopyTo(ms);
        return ms.ToArray();
    }

    // Abre Live Captions en un idioma (oculto), reproduce el audio y devuelve la transcripción reconstruida.
    string? Measure(string lang, byte[] wav)
    {
        Lc.KillAll();
        Lc.WriteLanguage(code[lang]);
        Thread.Sleep(300);
        if (Lc.Start() == null) return null;
        var w = Lc.WaitWindow(_ => true, 20000);
        if (w == null) return null;
        Native.Hide(w.Hwnd);
        // Espera a que Live Captions esté listo (aviso «Listo para mostrar…» o texto).
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < 20000)
        {
            var (cap, ready) = w.State();
            if (ready != null || cap != null) break;
            Thread.Sleep(100);
        }
        Thread.Sleep(800);

        var player = new SoundPlayer(new MemoryStream(wav));
        var playing = Task.Run(() => { try { player.PlaySync(); } catch { /* sin salida de audio */ } });

        // Se guardan las lecturas distintas de Live Captions. Cada lectura es ACUMULATIVA: contiene al frente la
        // frase que se está revisando y, a continuación, todo el texto ya fijado desde el principio (una frase por
        // línea). Por eso no se van uniendo (eso duplicaba todo); se reconstruye al final a partir de las lecturas.
        var snaps = new List<string>();
        var last = "";
        void Grab()
        {
            var cap = w.State().Caption;
            if (!string.IsNullOrWhiteSpace(cap) && cap != last) { snaps.Add(cap!); last = cap!; }
        }
        while (!playing.IsCompleted) { Grab(); Thread.Sleep(120); }
        for (int i = 0; i < 25; i++) { Grab(); Thread.Sleep(120); } // un poco más para las últimas palabras
        return Reconstruct(snaps);
    }

    // Reconstruye todo lo dicho a partir de las lecturas acumulativas de Live Captions.
    // Cada lectura = [frase en curso, al frente] + [historial completo, una frase ya fijada por línea].
    // El historial crece y es estable, así que la lectura con más líneas tiene todas las frases menos la primera
    // (que va pegada a la frase en curso en la línea 0). La primera frase se recupera como el sufijo común de la
    // línea 0 entre las lecturas completas (la frase en curso cambia; la primera frase fijada no).
    static string Reconstruct(List<string> snaps)
    {
        var parsed = snaps
            .Select(s => s.Replace("\r", "").Split('\n').Select(x => x.Trim()).Where(x => x.Length > 0).ToArray())
            .Where(a => a.Length > 0).ToList();
        if (parsed.Count == 0) return "";
        int maxLines = parsed.Max(a => a.Length);
        var complete = parsed.Where(a => a.Length == maxLines).ToList();
        var chosen = complete[complete.Count - 1];
        var tail = chosen.Skip(1).ToList(); // frases 2..N, ya limpias

        // Primera frase: sufijo común (en palabras) de la línea 0 de las lecturas completas; si solo hay una, se
        // comparan las dos últimas lecturas cualesquiera.
        var line0s = complete.Select(a => a[0]).ToList();
        if (line0s.Count < 2 && parsed.Count >= 2) line0s = parsed.Skip(parsed.Count - 2).Select(a => a[0]).ToList();
        var sent1 = LongestCommonWordSuffix(line0s);
        if (sent1.Length == 0) sent1 = chosen[0];

        var parts = new List<string> { sent1 };
        parts.AddRange(tail);
        return string.Join(" ", parts.Where(p => p.Length > 0));
    }

    // Sufijo común más largo, comparando palabras normalizadas pero devolviendo el texto real de la primera cadena.
    static string LongestCommonWordSuffix(List<string> lines)
    {
        if (lines.Count == 0) return "";
        var wordLists = lines.Select(l => l.Split(' ', StringSplitOptions.RemoveEmptyEntries)).ToList();
        var normLists = wordLists.Select(ws => ws.Select(Norm).ToArray()).ToList();
        if (lines.Count == 1) return lines[0];
        int k = 0;
        int minLen = normLists.Min(n => n.Length);
        while (k < minLen)
        {
            var w0 = normLists[0][normLists[0].Length - 1 - k];
            bool same = w0.Length > 0 && normLists.All(n => n[n.Length - 1 - k] == w0);
            if (!same) break;
            k++;
        }
        if (k == 0) return "";
        var src = wordLists[0];
        return string.Join(" ", src.Skip(src.Length - k));
    }

    // Normaliza una palabra como el WER (minúsculas, sin tildes salvo la ñ, sin signos).
    static string Norm(string token)
    {
        var w = Wer.Words(token);
        return w.Count > 0 ? string.Join("", w) : "";
    }

    void Cleanup()
    {
        r.Title("Cierre");
        Lc.KillAll();
        if (origLang != null) Lc.WriteLanguage(origLang);
        r.Line($"Live Captions quedó cerrado y con su idioma original ({origLang ?? "sin cambios"}).");
    }
}
