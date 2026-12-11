using System.Diagnostics;
using System.Text.RegularExpressions;
using Microsoft.Win32;
using Windows.Devices.Enumeration;
using Windows.Media.Devices;

namespace PruebaLiveCaptions;

// Una prueba: suena una frase y, al segundo de empezar, se cambia el idioma de Live Captions (o no, en las de
// referencia). Se anota cuándo aparece cada palabra de la frase en los subtítulos.
internal sealed class Trial
{
    public required string Code;      // R1, C1, A1, B1…
    public required string Via;
    public required string From, To;
    public required Sentence S;
    public double Trig = -1;          // segundo del audio en que empieza el cambio (-1: sin cambio)
    public bool ActionOk = true;
    public double?[] Seen = Array.Empty<double?>();
    public double? ReadyT, TextT, DetectT;
    public string FinalText = "";
    public int Polls;
    readonly List<(double T, string What)> events = new();

    public void Ev(Stopwatch clock, string what) { lock (events) events.Add((clock.Elapsed.TotalSeconds, what)); }
    public List<(double T, string What)> Events { get { lock (events) return events.OrderBy(e => e.T).ToList(); } }

    public bool Switch => Trig >= 0;
    public double Ref => Switch ? Trig : (S.Start.Length > 0 ? S.Start[0] : 0);
    public int TrigIdx => Switch ? S.IndexAt(Trig) : 0;
    public int First { get { for (int i = 0; i < Seen.Length; i++) if (Seen[i] != null) return i; return -1; } }
    public bool Heard => First >= 0;
    // Palabras dichas desde el cambio (o desde el principio) que no llegaron a aparecer antes de la primera captada.
    public int Lost => Heard ? Math.Max(0, First - TrigIdx) : S.Words.Length - TrigIdx;
    // Palabras dichas antes del cambio que aun así aparecieron (Live Captions habría guardado ese audio).
    public int Early => Heard ? Math.Max(0, TrigIdx - First) : 0;
    // Segundos de audio sin texto: desde el cambio hasta que empieza la primera palabra captada.
    public double Dead => Heard ? Math.Max(0, S.Start[First] - Ref) : S.Duration - Ref;
    public int Spoken => S.Words.Length - TrigIdx;
    public bool Ok => Heard || DetectT != null || ReadyT != null;

    public IEnumerable<double> Latencies()
    {
        if (!Heard) yield break;
        for (int i = First; i < Seen.Length; i++) if (Seen[i] is double t) yield return t - S.End[i];
    }
}

// Fase 0, prueba 0.2 (plan de la etapa 2). La 0.1 mostró que Windows no abre dos Live Captions a la vez y que
// el idioma se guarda en HKCU\Software\Microsoft\LiveCaptions\UI|CaptionLanguage. Esta prueba mide cuántas
// palabras se pierden en cada cambio de idioma por tres vías (menú, ajuste escrito en vivo, ajuste y reapertura)
// y prueba dos trucos para abrir una segunda instancia.
internal sealed class Probe
{
    const double TriggerAt = 1.0;   // segundo de la frase en que empieza el cambio de idioma
    const double TailSeconds = 4.0; // escucha tras terminar la frase

    readonly Report r;
    readonly Tts tts;
    readonly bool ask;
    volatile LcWindow? a;
    string cur = "en";              // idioma actual de Live Captions
    string l0 = "en";               // idioma con el que se hacen las pruebas de referencia
    string? origLang;               // valor de CaptionLanguage al empezar (se restaura al final)
    readonly Dictionary<string, string> code = new() { ["en"] = "en-US", ["es"] = "es-MX" };
    bool liveWorks;                 // la vía C funcionó
    readonly List<string> packNames = new();
    readonly List<Trial> trials = new();

    public Probe(Report r, bool ask) { this.r = r; this.ask = ask; tts = new Tts(r); }

    public int Run()
    {
        Intro();
        if (!Ask("Live Captions se cerrará si está abierto y se abrirá varias veces. ¿Continuar? [S/n]")) return 2;
        SystemInfo();
        if (!File.Exists(Lc.ExePath)) { r.Result("Live Captions", "no existe LiveCaptions.exe en este equipo"); return 3; }
        r.Title("Frases de prueba");
        if (!tts.Init()) { r.Result("Frases de prueba", "faltan las voces de Windows en inglés o en español"); return 3; }

        r.Title("Arranque de Live Captions");
        if (!Setup(l0)) { Cleanup(); return 4; }

        Investigate();

        r.Title("Referencia: sin cambio de idioma");
        var r1 = RunTrial("R1", "sin cambio", l0, null);
        if (r1.Heard)
        {
            r.Title("Vía C · Escribir el ajuste de idioma con Live Captions abierto");
            ViaLive();

            r.Title("Vía A · Menú de Live Captions (ventana oculta)");
            ViaMenu();

            r.Title("Vía B · Escribir el ajuste y reabrir Live Captions");
            ViaRestart();

            r.Title("Vía D · Reapertura con el proceso ya preparado");
            ViaPrepared();

            Summary();
        }
        else r.Result("Referencia", "Live Captions no escribió la frase de prueba; revise el volumen y que el sonido salga por la salida predeterminada. " +
                                    "Se omiten las mediciones de cambio de idioma");

        SecondInstance();
        Cleanup();
        return r1.Heard ? 0 : 5;
    }

    // ------------------------------------------------------------------ inicio

    void Intro()
    {
        Console.WriteLine($"Interpreter Pro · Prueba de Live Captions (fase 0, versión {Report.Version})");
        Console.WriteLine();
        Console.WriteLine("Este programa mide en su equipo cuántas palabras se pierden cada vez que Live Captions cambia");
        Console.WriteLine("de idioma, por cuatro vías distintas, y prueba cinco formas de abrir una segunda Live Captions.");
        Console.WriteLine();
        Console.WriteLine("Dura unos 7 minutos. Sonarán frases en inglés y en español por los altavoces:");
        Console.WriteLine("mantenga el volumen audible, cierre otros audios y videos, y no use el equipo mientras tanto.");
        Console.WriteLine("La ventana de Live Captions permanecerá oculta casi todo el tiempo.");
        Console.WriteLine();
        Console.WriteLine("Al final se guarda un informe en el Escritorio. El programa no envía nada por internet.");
        Console.WriteLine();
    }

    bool Ask(string q)
    {
        if (!ask) return true;
        Console.Write(q + " ");
        var s = (Console.ReadLine() ?? "").Trim().ToLowerInvariant();
        return s == "" || s.StartsWith('s') || s.StartsWith('y');
    }

    void SystemInfo()
    {
        r.Title("Equipo");
        try
        {
            using var k = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
            var build = k?.GetValue("CurrentBuild")?.ToString() ?? "?";
            var ubr = k?.GetValue("UBR")?.ToString() ?? "?";
            var display = k?.GetValue("DisplayVersion")?.ToString() ?? "?";
            int.TryParse(build, out var b);
            r.Result("Windows", $"{(b >= 22000 ? "Windows 11" : "Windows 10 o anterior")} {display}, compilación {build}.{ubr}");
        }
        catch (Exception ex) { r.Result("Windows", "no se pudo leer: " + ex.Message); }
        try
        {
            using var k = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            r.Result("Procesador", $"{k?.GetValue("ProcessorNameString")?.ToString()?.Trim()} ({Environment.ProcessorCount} hilos), " +
                                   $"{Native.TotalMemory() / 1073741824.0:0.0} GB de memoria");
        }
        catch { /* sin acceso */ }
        var exe = Lc.ExePath;
        if (File.Exists(exe)) r.Result("LiveCaptions.exe", $"versión {FileVersionInfo.GetVersionInfo(exe).FileVersion}");

        var packs = new List<string>();
        try
        {
            using var k = Registry.CurrentUser.OpenSubKey(@"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages");
            foreach (var n in k?.GetSubKeyNames() ?? Array.Empty<string>())
            {
                var m = Regex.Match(n, @"^MicrosoftWindows\.Speech\.([a-z]{2,3}-[A-Za-z]{2,4})\.", RegexOptions.IgnoreCase);
                if (m.Success) { packs.Add(m.Groups[1].Value); packNames.Add(n); }
            }
        }
        catch { /* sin acceso */ }
        r.Result("Idiomas de Live Captions instalados", packs.Count == 0 ? "no se encontraron" : string.Join(", ", packs));

        origLang = Lc.ReadLanguage();
        string Pick(string lang, string[] prefer)
        {
            if (origLang != null && origLang.StartsWith(lang, StringComparison.OrdinalIgnoreCase)) return origLang;
            foreach (var p in prefer)
            {
                var hit = packs.FirstOrDefault(x => x.Equals(p, StringComparison.OrdinalIgnoreCase));
                if (hit != null) return hit;
            }
            return packs.FirstOrDefault(x => x.StartsWith(lang, StringComparison.OrdinalIgnoreCase)) ?? prefer[0];
        }
        code["en"] = Pick("en", new[] { "en-US", "en-GB", "en-CA", "en-AU" });
        code["es"] = Pick("es", new[] { "es-MX", "es-US", "es-ES" });
        l0 = origLang != null && origLang.StartsWith("es", StringComparison.OrdinalIgnoreCase) ? "es" : "en";
        r.Result("Idioma de Live Captions al empezar", $"{origLang ?? "(sin ajuste)"}; se usarán {code["en"]} y {code["es"]}");
        foreach (var lang in new[] { "en", "es" })
            if (!packs.Contains(code[lang], StringComparer.OrdinalIgnoreCase))
                r.Line($"Aviso: no se encontró el paquete de {Lang.Name(lang)} ({code[lang]}); descárguelo en Live Captions › Ajustes › Cambiar idioma.");

        try
        {
            var id = MediaDevice.GetDefaultAudioRenderId(AudioDeviceRole.Default);
            var name = string.IsNullOrEmpty(id) ? "(ninguna)" : DeviceInformation.CreateFromIdAsync(id).AsTask().GetAwaiter().GetResult().Name;
            r.Result("Salida de sonido predeterminada", name);
        }
        catch { /* sin dispositivos */ }
    }

    // ------------------------------------------------------------------ utilidades

    // Cierra Live Captions, escribe el idioma y lo abre oculto. Espera el aviso «Listo para mostrar…» o el texto.
    bool Setup(string lang)
    {
        a = null;
        Lc.KillAll();
        Lc.WriteLanguage(code[lang]);
        Thread.Sleep(300);
        var sw = Stopwatch.StartNew();
        if (Lc.Start() == null) { r.Line("No se pudo abrir LiveCaptions.exe."); return false; }
        var w = Lc.WaitWindow(_ => true, 20000);
        if (w == null) { r.Line("Live Captions no abrió su ventana en 20 s."); return false; }
        var winMs = sw.ElapsedMilliseconds;
        Native.Hide(w.Hwnd);
        string? state = null;
        while (sw.ElapsedMilliseconds < 25000)
        {
            var (cap, ready) = w.State();
            if (ready != null || cap != null) { state = ready ?? "texto de subtítulos"; break; }
            Thread.Sleep(100);
        }
        if (state == null)
        {
            r.Detail("--- Árbol de la ventana de Live Captions ---");
            r.Detail(Lc.Dump(w.Pid));
            r.Line("La ventana de Live Captions no muestra el aviso «Listo para mostrar subtítulos» ni texto. " +
                   "Ábralo con Windows + Ctrl + L, complete su configuración y repita la prueba.");
            return false;
        }
        if (!Lang.Label(lang).IsMatch(state) && state != "texto de subtítulos")
            r.Line($"Aviso: Live Captions muestra «{state}», no {Lang.Name(lang)}.");
        a = w;
        cur = lang;
        r.Line($"Live Captions abierto en {Lang.Name(lang)} y oculto: ventana a los {winMs} ms, «{state}» a los {sw.ElapsedMilliseconds} ms.");
        Thread.Sleep(1500);
        return true;
    }

    // Palabras de la frase que aparecen en el texto: las palabras ancla y las que las rodean sin interrupción.
    static HashSet<int> Match(Sentence s, string caption)
    {
        var all = Lang.Words(caption);
        int n = s.Words.Length + 25;
        var cap = all.Count > n ? all.GetRange(all.Count - n, n) : all;
        var hit = new HashSet<int>();
        for (int i = 0; i < s.Words.Length; i++)
        {
            if (!s.Anchor[i]) continue;
            for (int j = 0; j < cap.Count; j++)
            {
                if (cap[j] != s.Words[i]) continue;
                hit.Add(i);
                for (int k = 1; i - k >= 0 && j - k >= 0 && cap[j - k] == s.Words[i - k]; k++) hit.Add(i - k);
                for (int k = 1; i + k < s.Words.Length && j + k < cap.Count && cap[j + k] == s.Words[i + k]; k++) hit.Add(i + k);
            }
        }
        return hit;
    }

    // Reproduce una frase en «to» y, si hay acción, la lanza al segundo TriggerAt mientras se sigue leyendo
    // Live Captions cada 40 ms.
    Trial RunTrial(string id, string via, string to, Func<Stopwatch, Trial, bool>? action)
    {
        var s = tts.Next(to);
        var t = new Trial { Code = id, Via = via, From = cur, To = to, S = s, Seen = new double?[s.Words.Length] };
        if (action != null) t.Trig = TriggerAt;
        var label = Lang.Label(to);
        string? before = a?.State().Caption;
        bool gap = false;
        Task<bool>? act = null;
        double end = s.Duration + TailSeconds;

        var clock = tts.Play(s);
        t.Ev(clock, $"empieza la frase en {Lang.Name(to)} ({s.Words.Length} palabras, {s.Duration:0.0} s)");
        while (true)
        {
            double now = clock.Elapsed.TotalSeconds;
            if (action != null && act == null && now >= t.Trig)
            {
                before = a?.State().Caption;
                t.Ev(clock, "empieza el cambio de idioma");
                act = Task.Run(() => { try { return action(clock, t); } catch (Exception ex) { r.Detail("Error en el cambio: " + ex.Message); return false; } });
            }
            bool after = action == null || act != null;
            if (act != null && act.IsCompleted && t.ActionOk && !act.Result) t.ActionOk = false;
            bool busy = act != null && !act.IsCompleted;
            if ((now >= end && !busy) || now >= 45) break;

            var w = a;
            if (w != null)
            {
                var (cap, ready) = w.State();
                t.Polls++;
                if (action != null && after && ready != null && t.ReadyT == null && label.IsMatch(ready))
                {
                    t.ReadyT = clock.Elapsed.TotalSeconds;
                    t.Ev(clock, $"aviso «{ready}»");
                }
                if (after && string.IsNullOrEmpty(cap)) gap = true;
                if (!string.IsNullOrEmpty(cap))
                {
                    var at = clock.Elapsed.TotalSeconds;
                    if (after && t.TextT == null && (gap || cap != before)) { t.TextT = at; t.Ev(clock, "aparece texto nuevo"); }
                    foreach (var i in Match(s, cap)) t.Seen[i] ??= at;
                    if (action != null && after && gap && t.DetectT == null && Lang.Is(cap, to))
                    {
                        t.DetectT = at;
                        t.Ev(clock, $"el texto ya se reconoce como {Lang.Name(to)}");
                    }
                    t.FinalText = cap;
                }
            }
            Thread.Sleep(40);
        }
        tts.Wait();
        if (act != null) { try { act.Wait(20000); t.ActionOk &= act.IsCompleted && act.Result; } catch { t.ActionOk = false; } }

        Log(t);
        trials.Add(t);
        return t;
    }

    void Log(Trial t)
    {
        var s = t.S;
        var head = $"{t.Code} · {t.Via} · {(t.Switch ? $"{Lang.Name(t.From)} → {Lang.Name(t.To)}" : Lang.Name(t.To))}";
        string res;
        if (!t.ActionOk && t.Switch) res = "el cambio no se pudo hacer";
        else if (!t.Heard) res = $"no apareció ninguna palabra de la frase ({t.Spoken} palabras, {Secs(t.Dead)} de audio perdidos o más)";
        else
        {
            var first = t.First;
            res = (t.Switch ? $"perdidas {t.Lost} de {t.Spoken} palabras dichas desde el cambio ({Secs(t.Dead)} de audio)"
                            : $"perdidas {t.Lost} de {t.Spoken} palabras al empezar")
                + $"; primera palabra captada «{s.Words[first]}» (n.º {first + 1}, dicha a los {s.Start[first]:0.0} s, escrita a los {t.Seen[first]:0.0} s)";
            if (t.Early > 0) res += $"; captó {t.Early} palabras dichas antes del cambio";
            var lat = t.Latencies().ToList();
            if (!t.Switch && lat.Count > 0) res += $"; latencia mediana {Median(lat):0.00} s";
        }
        r.Line($"{head}: {res}.");

        r.Detail($"   Frase: «{s.Text}» ({(s.Timed ? "tiempos de la síntesis" : "tiempos estimados")}, {t.Polls} lecturas)");
        foreach (var (time, what) in t.Events) r.Detail($"   {time,6:0.00} s  {what}");
        if (t.Heard) r.Detail($"   {t.Seen[t.First],6:0.00} s  primera palabra de la frase en los subtítulos: «{s.Words[t.First]}»");
        var words = new List<string>();
        for (int i = 0; i < s.Words.Length; i++)
            words.Add($"{s.Words[i]}{(s.Anchor[i] ? "*" : "")}({s.Start[i]:0.0}→{(t.Seen[i] is double v ? v.ToString("0.0") : "—")})");
        r.Detail("   Palabras (dicha → escrita, * = ancla): " + string.Join(" ", words));
        r.Detail($"   Texto final: «{string.Join(' ', Lang.Tail(t.FinalText, 45))}»");
    }

    static string Secs(double s) => $"{s:0.0} s";
    static double Median(IEnumerable<double> xs)
    {
        var l = xs.OrderBy(x => x).ToList();
        if (l.Count == 0) return double.NaN;
        return l.Count % 2 == 1 ? l[l.Count / 2] : (l[l.Count / 2 - 1] + l[l.Count / 2]) / 2;
    }
    static double Pct(IEnumerable<double> xs, double p)
    {
        var l = xs.OrderBy(x => x).ToList();
        if (l.Count == 0) return double.NaN;
        return l[Math.Min(l.Count - 1, (int)Math.Floor(p * l.Count))];
    }

    // ------------------------------------------------------------------ vías de cambio

    // Vía C: escribir el ajuste con Live Captions abierto, por si lo vigila y cambia solo. En la 0.2 dejó de
    // escribir tras el ajuste; aquí se repite dos veces y se comprueba con una frase más en qué idioma quedó.
    void ViaLive()
    {
        for (int i = 1; i <= 2; i++)
        {
            if ((a == null || !a.Alive) && !Setup(cur)) return;
            var from = cur;
            var to = Lang.Other(cur);
            var t = RunTrial($"C{i}", "ajuste en vivo", to, (clock, tr) =>
            {
                Lc.WriteLanguage(code[to]);
                tr.Ev(clock, $"ajuste escrito: CaptionLanguage = {code[to]}");
                return true;
            });
            var k = RunTrial($"K{i}", "comprobación tras el ajuste en vivo", to, null);
            if (k.Heard && k.Lost * 2 < k.Spoken)
            {
                cur = to;
                liveWorks = true;
                r.Result($"Vía C · Intento {i}", $"SÍ: tras escribir el ajuste, Live Captions escribió la frase siguiente en {Lang.Name(to)}; " +
                                                 $"en la frase del cambio perdió {t.Lost} de {t.Spoken} palabras ({Secs(t.Dead)} de audio)");
            }
            else
            {
                Lc.WriteLanguage(code[from]);
                Thread.Sleep(1000);
                var k2 = RunTrial($"K{i}b", "comprobación en el idioma anterior", from, null);
                r.Result($"Vía C · Intento {i}", k2.Heard
                    ? $"NO: Live Captions siguió en {Lang.Name(from)}"
                    : $"NO: tras escribir el ajuste, Live Captions dejó de escribir en los dos idiomas");
                if (!k2.Heard) Setup(from);
            }
            Thread.Sleep(1500);
        }
    }

    // Vía A: el menú de Live Captions, con la ventana oculta como la tendrá la aplicación.
    void ViaMenu()
    {
        if (a == null && !Setup(cur)) return;
        var plan = new (string Id, bool Switch)[] { ("A1", true), ("R2", false), ("A2", true), ("A3", true), ("A4", true) };
        foreach (var (id, sw) in plan)
        {
            var to = sw ? Lang.Other(cur) : cur;
            var t = RunTrial(id, sw ? "menú" : "sin cambio", to, sw ? (clock, tr) =>
            {
                var w = a;
                if (w == null) return false;
                var ms = Lc.SwitchLanguage(w, to, r, dump: false);
                if (ms < 0) return false;
                tr.Ev(clock, $"menú recorrido en {ms} ms (Continuar pulsado)");
                return true;
            } : null);
            if (sw && !t.ActionOk)
            {
                r.Line("No se pudo recorrer el menú; se omiten los demás cambios por esta vía.");
                if (a != null) { r.Detail("--- Árbol de la ventana ---"); r.Detail(Lc.Dump(a.Pid)); }
                break;
            }
            if (sw && t.Ok) cur = to;
            Thread.Sleep(1500);
        }
    }

    // Vía B: escribir el ajuste, cerrar Live Captions y volver a abrirlo.
    void ViaRestart()
    {
        for (int i = 1; i <= 4; i++)
        {
            var to = Lang.Other(cur);
            var t = RunTrial($"B{i}", "ajuste y reapertura", to, (clock, tr) =>
            {
                Lc.WriteLanguage(code[to]);
                tr.Ev(clock, $"ajuste escrito: CaptionLanguage = {code[to]}");
                a = null;
                Lc.KillAll();
                tr.Ev(clock, "Live Captions cerrado");
                if (Lc.Start() == null) return false;
                tr.Ev(clock, "Live Captions iniciado");
                var w = Lc.WaitWindow(_ => true, 20000);
                if (w == null) return false;
                Native.Hide(w.Hwnd);
                a = w;
                tr.Ev(clock, "ventana encontrada y ocultada");
                return true;
            });
            if (t.Ok) cur = to;
            if (a == null || !a.Alive)
            {
                r.Line("Live Captions no quedó abierto; se vuelve a abrir.");
                if (!Setup(cur)) return;
            }
            Thread.Sleep(1500);
        }
    }

    // Vía D: como la B, pero el nuevo proceso de Live Captions se crea suspendido antes del cambio,
    // de modo que en el cambio solo hay que cerrar el anterior y reanudarlo.
    void ViaPrepared()
    {
        for (int i = 1; i <= 2; i++)
        {
            if (a == null && !Setup(cur)) return;
            var to = Lang.Other(cur);
            var standby = Win.Start(Lc.ExePath, null, null, suspended: true);
            if (standby == null) { r.Result("Vía D · Proceso preparado", "no se pudo crear el proceso suspendido"); return; }
            Thread.Sleep(500);
            var t = RunTrial($"D{i}", "proceso preparado", to, (clock, tr) =>
            {
                Lc.WriteLanguage(code[to]);
                tr.Ev(clock, $"ajuste escrito: CaptionLanguage = {code[to]}");
                a = null;
                Lc.KillExcept(standby.Pid);
                tr.Ev(clock, "Live Captions anterior cerrado");
                standby.Resume();
                tr.Ev(clock, "proceso preparado reanudado");
                var w = Lc.WaitWindow(x => x.Pid == standby.Pid, 20000);
                if (w == null) return false;
                Native.Hide(w.Hwnd);
                a = w;
                tr.Ev(clock, "ventana encontrada y ocultada");
                return true;
            });
            standby.Close();
            if (t.Ok) cur = to;
            if (a == null || !a.Alive)
            {
                r.Line("Live Captions no quedó abierto; se vuelve a abrir.");
                if (!Setup(cur)) return;
            }
            Thread.Sleep(1500);
        }
    }

    // ------------------------------------------------------------------ cómo está hecho Live Captions

    void Investigate()
    {
        r.Title("Cómo está hecho Live Captions");
        if (a == null) return;
        var pid = a.Pid;
        r.Result("Identidad del proceso", Win.Redact(Win.Identity(pid)));
        try
        {
            var mods = Process.GetProcessById(pid).Modules.Cast<ProcessModule>().Select(m => Win.Redact(m.FileName ?? m.ModuleName)).ToList();
            r.Detail($"--- Módulos cargados por Live Captions ({mods.Count}) ---");
            foreach (var m in mods) r.Detail("  " + m);
            var speech = mods.Select(m => Path.GetFileName(m))
                .Where(m => Regex.IsMatch(m, "(?i)(speech|caption|onnx|asr|recogn|winml|directml|audio|mmdev|neural|model|transcri|lstm|kws)"))
                .Distinct().ToList();
            r.Result("Módulos de voz, audio y modelos", speech.Count == 0 ? "ninguno reconocible" : string.Join(", ", speech));
        }
        catch (Exception ex) { r.Result("Módulos de Live Captions", "no se pudieron leer: " + ex.Message); }
        // Archivos de los paquetes de voz: muestran en qué formato están los modelos.
        var apps = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "WindowsApps");
        foreach (var pk in packNames)
        {
            var dir = Path.Combine(apps, pk);
            try
            {
                var files = Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories).Take(300)
                    .Select(f => new FileInfo(f)).ToList();
                r.Detail($"--- Archivos de {pk} ({files.Count}) ---");
                foreach (var f in files) r.Detail($"  {Path.GetRelativePath(dir, f.FullName)}  {f.Length / 1024} KB");
                var kinds = files.GroupBy(f => f.Extension.ToLowerInvariant()).OrderByDescending(g => g.Sum(f => f.Length))
                    .Take(6).Select(g => $"{(g.Key == "" ? "(sin extensión)" : g.Key)} {g.Sum(f => f.Length) / 1048576.0:0} MB");
                r.Result($"Paquete {Regex.Match(pk, @"Speech\.([^.]+)").Groups[1].Value}", $"{files.Count} archivos, {files.Sum(f => f.Length) / 1048576.0:0} MB: {string.Join(", ", kinds)}");
            }
            catch (Exception ex) { r.Detail($"--- {pk}: no se pudo leer ({ex.GetType().Name}) ---"); }
        }

        var hs = Win.NamedHandles(pid, out var err);
        if (hs == null) { r.Result("Objetos con nombre de Live Captions", err); return; }
        r.Detail($"--- Objetos con nombre abiertos por Live Captions ({hs.Count}) ---");
        foreach (var h in hs.OrderBy(h => h.Type).ThenBy(h => h.Name)) r.Detail($"  {h.Type,-12} {Win.Redact(h.Name)}");
        var own = hs.Where(h => h.Type is "Mutant" or "Event" or "Semaphore" or "Section" && IsAppObject(h.Name)).ToList();
        r.Result("Objetos de sincronización propios", own.Count == 0 ? "ninguno"
            : string.Join("; ", own.Select(h => $"{h.Type} {Win.Redact(ShortName(h.Name))}")));
    }

    static bool IsAppObject(string name) =>
        name.Contains("BaseNamedObjects", StringComparison.OrdinalIgnoreCase) || name.Contains("AppContainerNamedObjects", StringComparison.OrdinalIgnoreCase);

    static string ShortName(string n)
    {
        var i = n.IndexOf("NamedObjects\\", StringComparison.OrdinalIgnoreCase);
        return i >= 0 ? n[(i + 13)..] : n;
    }

    // ------------------------------------------------------------------ segunda instancia

    // Una segunda Live Captions abierta por algún truco: su texto y cómo cerrarla.
    sealed class Second
    {
        public int Pid;
        public required Func<string?> Caption;
        public required Action Close;
        public bool Readable = true;
    }

    // P1b: la 0.1 mostró que una segunda apertura termina sola. Se prueban cinco trucos, del más inocuo
    // al más brusco. Con dos ventanas abiertas, P2 comprueba si cada una escribe en su idioma.
    void SecondInstance()
    {
        r.Title("P1b · Segunda instancia");
        if ((a == null || !a.Alive) && !Setup(cur)) return;
        var keep = cur;
        var other = Lang.Other(cur);
        // Si Live Captions cambia de idioma al escribir el ajuste en vivo, no se toca: cambiaría también la primera.
        bool setLang = !liveWorks;
        var copyDir = Path.Combine(Path.GetTempPath(), "InterpreterPro-LiveCaptions");
        bool desktopOk = false;

        bool Try(string name, Func<LcWindow, (Second? S, string Note)> open)
        {
            if ((a == null || !a.Alive) && !Setup(keep)) return false;
            var first = a!;
            if (setLang) Lc.WriteLanguage(code[other]);
            (Second? S, string Note) res;
            try { res = open(first); }
            catch (Exception ex) { res = (null, "error: " + ex.Message); }
            if (setLang) Lc.WriteLanguage(code[keep]);
            bool alive = first.Alive;
            bool ok = res.S != null && alive;
            var note = string.IsNullOrEmpty(res.Note) ? "" : $" ({res.Note})";
            if (ok) r.Result(name, $"SÍ: dos Live Captions abiertas a la vez{note}");
            else if (res.S != null) r.Result(name, $"NO: la nueva sustituyó a la primera{note}");
            else r.Result(name, $"NO{note}");
            if (ok && res.S!.Readable && setLang) TwoLanguages(() => first.State().Caption, res.S.Caption, keep, other);
            else if (ok && !res.S!.Readable) r.Line("La segunda Live Captions está abierta, pero su texto no se pudo leer.");
            try { res.S?.Close(); } catch { /* ya cerrada */ }
            Thread.Sleep(1000);
            if (!first.Alive) { a = null; Setup(keep); }
            return ok;
        }

        Try("P1b · Truco 1, RunningState a 0", first =>
        {
            var run0 = Lc.ReadRunningState();
            Lc.WriteRunningState(0);
            var p = Lc.Start();
            var s = SameDesktop(first, p);
            Lc.WriteRunningState(run0);
            return (s, ExitNote(p));
        });

        Try("P1b · Truco 2, copia de LiveCaptions.exe", first =>
        {
            var exe = Lc.CopyExe(copyDir);
            if (exe == null) return (null, "no se pudo copiar el programa a una carpeta temporal");
            var p = Lc.StartFrom(exe);
            return (SameDesktop(first, p), ExitNote(p));
        });
        try { if (Directory.Exists(copyDir)) Directory.Delete(copyDir, true); } catch { /* en uso: Windows la limpiará */ }

        desktopOk = Try("P1b · Truco 3, otro escritorio de Windows", first => OtherDesktop(first));

        Try("P1b · Truco 4, cerrar los objetos de instancia única", first =>
        {
            var hs = Win.NamedHandles(first.Pid, out var err);
            if (hs == null) return (null, err);
            var own = hs.Where(h => h.Type is "Mutant" or "Event" or "Semaphore" or "Section" && IsAppObject(h.Name)).ToList();
            var mutants = own.Where(h => h.Type == "Mutant").ToList();
            int closed = mutants.Count(h => Win.CloseRemote(first.Pid, h.Value));
            var note = $"cerrados {closed} de {mutants.Count} mutex";
            var p = Lc.Start();
            var s = SameDesktop(first, p);
            if (s != null) return (s, note);
            var rest = own.Where(h => h.Type != "Mutant").ToList();
            closed = rest.Count(h => Win.CloseRemote(first.Pid, h.Value));
            note += $"; después, {closed} de {rest.Count} eventos, semáforos y secciones";
            if (!first.Alive) return (null, note + "; la primera Live Captions se cerró");
            p = Lc.Start();
            s = SameDesktop(first, p);
            if (s == null && !desktopOk && first.Alive)
            {
                // Truco 5: con los objetos ya cerrados, abrir la segunda en otro escritorio.
                var (s5, note5) = OtherDesktop(first);
                r.Result("P1b · Truco 5, objetos cerrados y otro escritorio", s5 != null && first.Alive ? $"SÍ ({note5})" : $"NO ({note5})");
                if (s5 != null) return (s5, note + "; segunda abierta en otro escritorio");
            }
            return (s, note + "; " + ExitNote(p));
        });
    }

    static string ExitNote(Process? p)
    {
        try
        {
            if (p == null) return "no se pudo abrir";
            p.Refresh();
            return p.HasExited ? $"la segunda apertura terminó con código {p.ExitCode}" : "la segunda apertura sigue en marcha";
        }
        catch { return ""; }
    }

    // Espera una segunda ventana de Live Captions en este escritorio.
    static Second? SameDesktop(LcWindow first, Process? p)
    {
        if (p == null) return null;
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < 8000)
        {
            var w = Lc.Windows().FirstOrDefault(x => x.Hwnd != first.Hwnd);
            if (w != null)
            {
                Native.Hide(w.Hwnd);
                return new Second { Pid = w.Pid, Caption = () => w.State().Caption, Close = () => { if (w.Pid != first.Pid) Lc.Kill(w.Pid); } };
            }
            try { if (p.HasExited && sw.ElapsedMilliseconds > 2000) break; } catch { /* sin acceso */ }
            Thread.Sleep(200);
        }
        return null;
    }

    // Abre Live Captions en un escritorio de Windows aparte (invisible) y la lee con una copia de este programa
    // abierta en ese mismo escritorio.
    (Second? S, string Note) OtherDesktop(LcWindow first)
    {
        const string name = "InterpreterProLC";
        var desk = Win.NewDesktop(name);
        if (desk == IntPtr.Zero) return (null, $"no se pudo crear otro escritorio (error {System.Runtime.InteropServices.Marshal.GetLastWin32Error()})");
        var lc = Win.Start(Lc.ExePath, null, "WinSta0\\" + name, suspended: false);
        if (lc == null) { Win.CloseDesktop(desk); return (null, "no se pudo abrir Live Captions en el otro escritorio"); }
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < 5000 && Win.ExitCode(lc) == 259) Thread.Sleep(200);
        var codeNow = Win.ExitCode(lc);
        if (codeNow != 259)
        {
            lc.Close();
            Win.CloseDesktop(desk);
            return (null, $"la Live Captions del otro escritorio terminó con código {codeNow}");
        }
        var file = Path.Combine(Path.GetTempPath(), $"InterpreterPro-lector-{Environment.ProcessId}.txt");
        try { File.Delete(file); File.Delete(file + ".fin"); } catch { /* no existía */ }
        var me = Environment.ProcessPath;
        var reader = me == null ? null : Win.Start(me, $"--lector \"{file}\"", "WinSta0\\" + name, suspended: false, noWindow: true);
        var client = new Reader.Client(file);
        sw.Restart();
        while (sw.ElapsedMilliseconds < 12000)
        {
            client.Poll();
            if (client.Windows >= 1) break;
            Thread.Sleep(200);
        }
        var note = $"proceso {lc.Pid} abierto en otro escritorio; " +
                   (client.Windows >= 1 ? "su ventana se lee desde ese escritorio" :
                    client.Beats > 0 ? "el lector no ve su ventana" : "el lector no arrancó");
        var second = new Second
        {
            Pid = lc.Pid,
            Readable = client.Windows >= 1,
            Caption = () => client.Caption(lc.Pid),
            Close = () =>
            {
                try { File.WriteAllText(file + ".fin", ""); } catch { /* sin acceso */ }
                Thread.Sleep(800);
                Lc.Kill(lc.Pid);
                if (reader != null) { try { Process.GetProcessById(reader.Pid).Kill(); } catch { /* ya cerrado */ } reader.Close(); }
                lc.Close();
                Thread.Sleep(300);
                Win.CloseDesktop(desk);
                try { File.Delete(file); File.Delete(file + ".fin"); } catch { /* en uso */ }
            },
        };
        return (second, note);
    }

    // P2: con dos Live Captions abiertas, ¿escribe cada una en su idioma?
    void TwoLanguages(Func<string?> capA, Func<string?> capB, string l1, string l2)
    {
        Thread.Sleep(2000);
        var got = new Dictionary<string, (int A, int B, int N)>();
        foreach (var lang in new[] { l1, l2 })
        {
            var s = tts.Next(lang);
            var hitA = new HashSet<int>();
            var hitB = new HashSet<int>();
            var clock = tts.Play(s);
            while (clock.Elapsed.TotalSeconds < s.Duration + TailSeconds)
            {
                var ca = capA();
                var cb = capB();
                if (!string.IsNullOrEmpty(ca)) hitA.UnionWith(Match(s, ca));
                if (!string.IsNullOrEmpty(cb)) hitB.UnionWith(Match(s, cb));
                Thread.Sleep(60);
            }
            tts.Wait();
            got[lang] = (hitA.Count, hitB.Count, s.Words.Length);
            r.Line($"Frase en {Lang.Name(lang)}: la primera Live Captions escribió {hitA.Count} de {s.Words.Length} palabras; la segunda, {hitB.Count}.");
            r.Detail($"   Primera: «{string.Join(' ', Lang.Tail(capA() ?? "", 40))}»");
            r.Detail($"   Segunda: «{string.Join(' ', Lang.Tail(capB() ?? "", 40))}»");
            Thread.Sleep(1500);
        }
        bool aOk = got[l1].A * 3 >= got[l1].N && got[l2].A * 3 < got[l2].N;
        bool bOk = got[l2].B * 3 >= got[l2].N && got[l1].B * 3 < got[l1].N;
        r.Result("P2 · Un idioma por instancia", aOk && bOk
            ? $"SÍ: la primera escribió solo {Lang.Name(l1)} y la segunda solo {Lang.Name(l2)}"
            : "NO: las dos no se repartieron los idiomas (detalle en el registro)");
    }

    // ------------------------------------------------------------------ resumen

    void Summary()
    {
        r.Title("Resumen de los cambios de idioma");
        var refs = trials.Where(t => !t.Switch && t.Heard).ToList();
        var lat = refs.SelectMany(t => t.Latencies()).ToList();
        if (refs.Count > 0)
        {
            r.Result("Referencia sin cambio", $"{string.Join(", ", refs.Select(t => $"{t.Code} ({Lang.Name(t.To)}) perdió {t.Lost}"))} palabras al empezar" +
                (lat.Count > 0 ? $"; latencia de Live Captions: mediana {Median(lat):0.00} s, p90 {Pct(lat, 0.9):0.00} s (desde que termina cada palabra hasta que aparece)" : ""));
        }

        var rate = trials.Select(t => t.S).Distinct().Where(s => s.Words.Length > 1)
            .Select(s => s.Words.Length / Math.Max(0.5, s.End[^1] - s.Start[0])).DefaultIfEmpty(0).Average();

        string? best = null;
        double bestDead = double.MaxValue;
        foreach (var (prefix, name) in new[] { ("A", "Vía A · Menú"), ("C", "Vía C · Ajuste en vivo"), ("B", "Vía B · Ajuste y reapertura"), ("D", "Vía D · Proceso preparado") })
        {
            var ts = trials.Where(t => t.Switch && t.Code.StartsWith(prefix) && t.ActionOk).ToList();
            if (ts.Count == 0 || (prefix == "C" && !liveWorks)) continue;
            var dead = ts.Select(t => t.Dead).ToList();
            var med = Median(dead);
            var steps = new List<string>();
            var ready = ts.Where(t => t.ReadyT != null).Select(t => t.ReadyT!.Value - t.Trig).ToList();
            if (ready.Count > 0) steps.Add($"aviso «Listo» en el nuevo idioma a los {Median(ready):0.0} s del cambio");
            var text = ts.Where(t => t.TextT != null).Select(t => t.TextT!.Value - t.Trig).ToList();
            if (text.Count > 0) steps.Add($"primer texto a los {Median(text):0.0} s");
            var early = ts.Sum(t => t.Early);
            if (early > 0) steps.Add($"{early} palabras dichas antes del cambio aparecieron igualmente");
            r.Result(name, $"{ts.Count} cambios; palabras perdidas {string.Join(", ", ts.Select(t => t.Heard ? t.Lost.ToString() : $"{t.Lost} (todas)"))}; " +
                           $"audio perdido {string.Join(", ", dead.Select(Secs))} (mediana {Secs(med)})" +
                           (steps.Count > 0 ? "; " + string.Join("; ", steps) : ""));
            if (ts.All(t => t.Heard) && med < bestDead) { bestDead = med; best = name; }
        }
        if (best != null)
            r.Result("Conclusión", $"la vía más rápida fue «{best}»: cada cambio deja sin texto unos {Secs(bestDead)} de audio " +
                                   $"(unas {bestDead * rate:0} palabras al ritmo de la voz de prueba, {rate:0.0} palabras/s), " +
                                   "más el tiempo que tarde la aplicación en notar que cambió el idioma");
        else r.Result("Conclusión", "ninguna vía logró que todas las frases aparecieran; detalle en el registro");
    }

    // ------------------------------------------------------------------ cierre

    public void Abort()
    {
        tts.Stop();
        Lc.KillAll();
        if (origLang != null) Lc.WriteLanguage(origLang);
    }

    void Cleanup()
    {
        r.Title("Cierre");
        tts.Stop();
        Lc.KillAll();
        if (origLang != null) Lc.WriteLanguage(origLang);
        r.Line($"Live Captions quedó cerrado y con su idioma original ({origLang ?? "sin cambios"}); puede abrirlo de nuevo con Windows + Ctrl + L.");
    }
}
