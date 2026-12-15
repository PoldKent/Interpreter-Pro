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

    // Prueba elegida: la estándar (90 s, voces limpias) o la exigente (3 min, acentos, turnos sin pausa, ruido,
    // llamada por altavoz). Son las mismas dos que ofrece la página web.
    bool exigente;
    (string Lang, string Text)[] Segmentos => exigente ? ReferenciaExigente.Segmentos : Referencia.Segmentos;
    double Segundos => exigente ? ReferenciaExigente.Segundos : Referencia.Segundos;
    string Recurso => exigente ? "prueba-exigente.wav" : "referencia-prueba.wav";
    string Nombre => exigente ? "exigente (3 min: seis voces y acentos, turnos sin pausa, ruido de sala de espera, llamada por altavoz)" : "estándar (90 s, voces limpias)";

    public Precision(Report r, bool ask, bool exigente = false) { this.r = r; this.ask = ask; this.exigente = exigente; }

    public int Run()
    {
        Console.WriteLine($"Interpreter Pro · Prueba de precisión de Live Captions (versión {Report.Version})");
        Console.WriteLine();
        Console.WriteLine("Abre dos Live Captions a la vez (una en inglés y otra en español), reproduce un audio de prueba");
        Console.WriteLine("bilingüe y mide su precisión combinada. Hágalo en el mismo equipo donde ejecutó la página web de la");
        Console.WriteLine("prueba, con el volumen audible y sin otros sonidos.");
        Console.WriteLine();
        if (ask && !exigente)
        {
            Console.WriteLine("¿Qué prueba quiere hacer? (la misma que eligió en la página web)");
            Console.WriteLine("  1. Estándar: 90 s, voces limpias (unos 2 minutos).");
            Console.WriteLine("  2. Exigente: 3 min, seis voces y acentos, turnos sin pausa, ruido y una llamada por altavoz (unos 4 minutos).");
            Console.Write("Escriba 1 o 2 y pulse Enter [1]: ");
            exigente = (Console.ReadLine() ?? "").Trim() == "2";
            Console.WriteLine();
        }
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
        r.Line($"Prueba: {Nombre}. Audio de {Segundos:0} s, {Segmentos.Length} intervenciones.");

        // La idea de la etapa 2: DOS Live Captions a la vez, una en inglés y otra en español (se comprobó en la
        // sonda 0.3 que es posible, cerrando los objetos de instancia única de la primera). Cada una reconoce su
        // idioma, y juntas captan la conversación bilingüe. Aquí se mide ese producto: se abren las dos, se reproduce
        // el audio UNA vez, y la precisión combinada (inglés en su instancia + español en la suya) se compara con la
        // del motor web sobre el mismo audio.
        r.Title("Dos Live Captions a la vez (inglés + español)");
        string? enText, esText;
        bool parallel;
        var both = MeasureBoth(wav);
        if (both != null)
        {
            (enText, esText) = both.Value;
            parallel = true;
            r.Line("Se abrieron dos Live Captions en paralelo: una en inglés y otra en español.");
        }
        else
        {
            // No se pudieron abrir las dos a la vez en este equipo: se mide cada idioma por separado. La precisión
            // por idioma es la misma (cada instancia solo reconoce su idioma), solo que no se demostró el paralelo.
            r.Line("No se pudieron abrir dos Live Captions a la vez en este equipo; se mide cada idioma por separado (la precisión por idioma es la misma).");
            parallel = false;
            enText = Measure("en", wav);
            esText = Measure("es", wav);
        }

        var byLang = new Dictionary<string, Wer.Result>();
        foreach (var (lang, text) in new[] { ("en", enText), ("es", esText) })
        {
            if (text == null) { r.Result($"Live Captions · {Lang.Name(lang)}", "no se pudo medir en este idioma"); continue; }
            var refOwn = string.Join(" ", Segmentos.Where(s => s.Lang == lang).Select(s => s.Text));
            var res = Wer.Score(refOwn, text, lang);
            byLang[lang] = res;
            r.Result($"Live Captions en {Lang.Name(lang)}", $"{Wer.Pct(res.Rate)} ({res.Dist} errores en {res.RefWords} palabras)");
            r.Detail($"   Transcripción en {Lang.Name(lang)}: «{text}»");
        }

        if (byLang.Count == 2)
        {
            // Precisión combinada de las dos instancias sobre toda la conversación (el producto de la etapa 2).
            int dist = byLang["en"].Dist + byLang["es"].Dist;
            int words = byLang["en"].RefWords + byLang["es"].RefWords;
            double rate = words > 0 ? (double)dist / words : 0;
            r.Result("Live Captions · dos a la vez (toda la conversación)", $"{Wer.Pct(rate)} ({dist} errores en {words} palabras)");
            r.Result("Para el informe", $"Live Captions (dos a la vez, prueba {(exigente ? "exigente" : "estándar")}): global {Wer.Pct(rate)}, inglés {Wer.Pct(byLang["en"].Rate)}, español {Wer.Pct(byLang["es"].Rate)}" + (parallel ? "" : " [medido por separado]"));
        }

        Cleanup();
        return 0;
    }

    byte[] LoadAudio()
    {
        var asm = Assembly.GetExecutingAssembly();
        var name = asm.GetManifestResourceNames().FirstOrDefault(n => n.EndsWith(Recurso, StringComparison.OrdinalIgnoreCase))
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

    static bool IsAppObject(string name) =>
        name.Contains("BaseNamedObjects", StringComparison.OrdinalIgnoreCase) || name.Contains("AppContainerNamedObjects", StringComparison.OrdinalIgnoreCase);

    static void WaitReady(LcWindow w, int timeoutMs = 20000)
    {
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < timeoutMs)
        {
            var (cap, ready) = w.State();
            if (ready != null || cap != null) return;
            Thread.Sleep(100);
        }
    }

    // Abre dos Live Captions a la vez (inglés + español) cerrando los objetos de instancia única de la primera
    // (comprobado en la sonda 0.3). Reproduce el audio una vez y captura ambas en paralelo. Devuelve las dos
    // transcripciones reconstruidas (inglés, español), o null si no se pudieron abrir las dos en este equipo.
    (string en, string es)? MeasureBoth(byte[] wav)
    {
        Lc.KillAll();
        // Instancia 1: inglés.
        Lc.WriteLanguage(code["en"]);
        Thread.Sleep(300);
        if (Lc.Start() == null) return null;
        var w1 = Lc.WaitWindow(_ => true, 20000);
        if (w1 == null) return null;
        Native.Hide(w1.Hwnd);
        WaitReady(w1);

        // Cierra los objetos de instancia única de la primera para permitir una segunda (mutex primero).
        var hs = Win.NamedHandles(w1.Pid, out _);
        var own = hs?.Where(h => h.Type is "Mutant" or "Event" or "Semaphore" or "Section" && IsAppObject(h.Name)).ToList()
                  ?? new List<Win.Handle>();
        foreach (var h in own.Where(h => h.Type == "Mutant")) Win.CloseRemote(w1.Pid, h.Value);

        // Instancia 2: español.
        Lc.WriteLanguage(code["es"]);
        Thread.Sleep(300);
        if (Lc.Start() == null) return null;
        var w2 = Lc.WaitWindow(x => x.Hwnd != w1.Hwnd && x.Pid != w1.Pid, 12000);
        if (w2 == null)
        {
            // La segunda no apareció: se cierran también eventos, semáforos y secciones, y se reintenta una vez.
            foreach (var h in own.Where(h => h.Type != "Mutant")) Win.CloseRemote(w1.Pid, h.Value);
            if (!w1.Alive) return null;
            if (Lc.Start() == null) return null;
            w2 = Lc.WaitWindow(x => x.Hwnd != w1.Hwnd && x.Pid != w1.Pid, 12000);
        }
        if (w2 == null || !w1.Alive) return null;
        Native.Hide(w2.Hwnd);
        WaitReady(w2);
        Thread.Sleep(800);

        // Reproduce el audio una vez; captura las dos ventanas a la vez.
        var s1 = new List<string>(); var s2 = new List<string>();
        var player = new SoundPlayer(new MemoryStream(wav));
        var playing = Task.Run(() => { try { player.PlaySync(); } catch { /* sin salida de audio */ } });
        string last1 = "", last2 = "";
        void Grab()
        {
            var c1 = w1.State().Caption; if (!string.IsNullOrWhiteSpace(c1) && c1 != last1) { s1.Add(c1!); last1 = c1!; }
            var c2 = w2.State().Caption; if (!string.IsNullOrWhiteSpace(c2) && c2 != last2) { s2.Add(c2!); last2 = c2!; }
        }
        while (!playing.IsCompleted) { Grab(); Thread.Sleep(120); }
        for (int i = 0; i < 25; i++) { Grab(); Thread.Sleep(120); }

        var t1 = Reconstruct(s1);
        var t2 = Reconstruct(s2);
        // La 1 se lanzó en inglés y la 2 en español; si la detección de idioma lo contradice con claridad, se cambian.
        if (Lang.Is(t1, "es") && Lang.Is(t2, "en")) return (t2, t1);
        return (t1, t2);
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
