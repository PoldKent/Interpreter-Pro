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

        var byLang = new Dictionary<string, Wer.Result>();
        foreach (var lang in new[] { "en", "es" })
        {
            r.Title($"Live Captions en {Lang.Name(lang)}");
            var full = Measure(lang, wav);
            if (full == null) { r.Result($"Live Captions · {Lang.Name(lang)}", "no se pudo preparar Live Captions en este idioma"); continue; }
            var refText = string.Join(" ", Referencia.Segmentos.Where(s => s.Lang == lang).Select(s => s.Text));
            var res = Wer.Score(refText, full);
            byLang[lang] = res;
            r.Result($"Live Captions · {Lang.Name(lang)}", $"{Wer.Pct(res.Rate)} ({res.Dist} errores en {res.RefWords} palabras)");
            r.Detail($"   Transcripción de Live Captions en {Lang.Name(lang)}: «{full}»");
        }

        if (byLang.Count == 2)
        {
            int dist = byLang["en"].Dist + byLang["es"].Dist;
            int words = byLang["en"].RefWords + byLang["es"].RefWords;
            double rate = words > 0 ? (double)dist / words : 0;
            r.Result("Live Captions · precisión global", $"{Wer.Pct(rate)} ({dist} errores en {words} palabras)");
            r.Result("Para el informe", $"Live Captions: global {Wer.Pct(rate)}, inglés {Wer.Pct(byLang["en"].Rate)}, español {Wer.Pct(byLang["es"].Rate)}");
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

        var full = "";
        var last = "";
        while (!playing.IsCompleted)
        {
            var cap = w.State().Caption;
            if (!string.IsNullOrEmpty(cap) && cap != last) { full = Merge(full, cap); last = cap!; }
            Thread.Sleep(120);
        }
        // Un poco más para recoger las últimas palabras.
        for (int i = 0; i < 25; i++)
        {
            var cap = w.State().Caption;
            if (!string.IsNullOrEmpty(cap) && cap != last) { full = Merge(full, cap); last = cap!; }
            Thread.Sleep(120);
        }
        return full;
    }

    // Live Captions muestra una ventana de texto que se desplaza; para reconstruir todo lo dicho se une cada
    // lectura con lo acumulado por la mayor coincidencia entre el final de lo acumulado y el principio de la lectura.
    static string Merge(string full, string cap)
    {
        if (full.Length == 0) return cap.Trim();
        var a = full.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var b = cap.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        int maxK = Math.Min(Math.Min(a.Length, b.Length), 30);
        int best = 0;
        for (int k = maxK; k >= 1; k--)
        {
            bool ok = true;
            for (int i = 0; i < k; i++)
                if (!a[a.Length - k + i].Equals(b[i], StringComparison.OrdinalIgnoreCase)) { ok = false; break; }
            if (ok) { best = k; break; }
        }
        if (best == 0)
        {
            // Sin coincidencia: la ventana saltó. Se añade todo (puede duplicar alguna palabra, poco frecuente).
            return (full + " " + cap).Trim();
        }
        var tail = b.Skip(best);
        return (full + " " + string.Join(' ', tail)).Trim();
    }

    void Cleanup()
    {
        r.Title("Cierre");
        Lc.KillAll();
        if (origLang != null) Lc.WriteLanguage(origLang);
        r.Line($"Live Captions quedó cerrado y con su idioma original ({origLang ?? "sin cambios"}).");
    }
}
