using System.Diagnostics;
using System.Windows.Automation;
using Microsoft.Win32;
using Windows.Devices.Enumeration;
using Windows.Media.Devices;

namespace PruebaLiveCaptions;

// Pruebas de la fase 0 (plan de la etapa 2):
//  P1 dos instancias a la vez · P2 un idioma distinto en cada una · P4 cambio de idioma (menú, ventana oculta,
//  ajuste y reapertura) · P5 consumo · P6 dispositivos. P3 (segunda cuenta de Windows) no se automatiza.
internal sealed class Probe
{
    readonly Report r;
    readonly Tts tts;
    readonly bool ask;
    LcWindow? a;
    string l0 = "en";      // idioma de Live Captions al empezar
    string cur = "en";     // idioma actual de la ventana A
    long baselineMs = -1;  // tiempo hasta ver texto cuando el idioma ya es el correcto (referencia)
    readonly List<long> switchTimes = new();

    public Probe(Report r, bool ask) { this.r = r; this.ask = ask; tts = new Tts(r); }

    public void StopAudio() => tts.Stop();

    public int Run()
    {
        Intro();
        if (!Ask("Live Captions se cerrará si está abierto y se abrirá varias veces. ¿Continuar? [S/n]")) return 2;
        SystemInfo();
        r.Title("Voces de prueba");
        tts.Init();
        r.Result("Voces de prueba", tts.Summary());

        var b = P1();
        if (a == null) return 3;
        if (!Baseline()) { Cleanup(); return 4; }
        if (b != null) P2(b);
        else r.Result("P2 · Un idioma por instancia", "no aplica: no hubo dos instancias");
        var keys = P4Menu();
        P4Hidden();
        P4Restart(keys);
        r.Result("P3 · Segunda cuenta de Windows", "no se prueba aquí; solo hará falta si P1 o P2 salen mal");
        Cleanup();
        return 0;
    }

    // ------------------------------------------------------------------ inicio

    void Intro()
    {
        Console.WriteLine("Interpreter Pro · Prueba de Live Captions (fase 0)");
        Console.WriteLine();
        Console.WriteLine("Este programa comprueba en su equipo:");
        Console.WriteLine("  1. si Windows permite abrir dos Live Captions a la vez;");
        Console.WriteLine("  2. si cada uno puede tener un idioma distinto (inglés y español);");
        Console.WriteLine("  3. cuánto tarda Live Captions en cambiar de idioma y dónde guarda ese ajuste;");
        Console.WriteLine("  4. cuánto procesador y memoria usa.");
        Console.WriteLine();
        Console.WriteLine("Dura entre 5 y 10 minutos. Sonarán frases de prueba en inglés y en español por los altavoces:");
        Console.WriteLine("mantenga el volumen audible y no use el equipo mientras tanto.");
        Console.WriteLine();
        Console.WriteLine("Antes de empezar: abra Live Captions al menos una vez (Windows + Ctrl + L), complete su configuración");
        Console.WriteLine("y descargue el inglés y el español (Ajustes de Live Captions › Cambiar idioma).");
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

    void Prompt(string text)
    {
        Console.ForegroundColor = ConsoleColor.Yellow;
        Console.WriteLine("   " + text);
        Console.ResetColor();
        r.Detail("Se pidió al usuario: " + text);
        Console.ReadLine();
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
            var edition = k?.GetValue("EditionID")?.ToString() ?? "?";
            int.TryParse(build, out var b);
            r.Result("Windows", $"{(b >= 22000 ? "Windows 11" : "Windows 10 o anterior")} {display}, compilación {build}.{ubr} ({edition})");
        }
        catch (Exception ex) { r.Result("Windows", "no se pudo leer: " + ex.Message); }
        try
        {
            using var k = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            r.Result("Procesador", $"{k?.GetValue("ProcessorNameString")?.ToString()?.Trim()} ({Environment.ProcessorCount} hilos)");
        }
        catch { /* sin acceso */ }
        r.Result("Memoria", $"{Native.TotalMemory() / 1073741824.0:0.0} GB");

        var exe = Lc.ExePath;
        r.Result("LiveCaptions.exe", File.Exists(exe) ? $"{exe}, versión {FileVersionInfo.GetVersionInfo(exe).FileVersion}" : "no existe en este equipo");

        try
        {
            using var k = Registry.CurrentUser.OpenSubKey(@"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages");
            var packs = k?.GetSubKeyNames().Where(n => n.Contains("Speech", StringComparison.OrdinalIgnoreCase)).ToList() ?? new();
            r.Result("Paquetes de voz", packs.Count == 0 ? "no se encontraron" : string.Join("; ", packs));
        }
        catch (Exception ex) { r.Result("Paquetes de voz", "no se pudo leer: " + ex.Message); }

        try
        {
            string Name(string id)
            {
                if (string.IsNullOrEmpty(id)) return "(ninguno)";
                try { return DeviceInformation.CreateFromIdAsync(id).AsTask().GetAwaiter().GetResult().Name; } catch { return id; }
            }
            r.Result("P6 · Salida predeterminada", Name(MediaDevice.GetDefaultAudioRenderId(AudioDeviceRole.Default)));
            r.Result("P6 · Salida de comunicaciones", Name(MediaDevice.GetDefaultAudioRenderId(AudioDeviceRole.Communications)));
            r.Result("P6 · Micrófono predeterminado", Name(MediaDevice.GetDefaultAudioCaptureId(AudioDeviceRole.Default)));
            r.Result("P6 · Micrófono de comunicaciones", Name(MediaDevice.GetDefaultAudioCaptureId(AudioDeviceRole.Communications)));
        }
        catch (Exception ex) { r.Result("P6 · Dispositivos", "no se pudieron leer: " + ex.Message); }

        var snap = Snap.Take();
        r.Detail("Ajustes de Live Captions y de voz al empezar:");
        foreach (var (key, v) in snap.Reg.Where(x => x.Key.Contains(@"\LiveCaptions", StringComparison.OrdinalIgnoreCase)))
            r.Detail($"  {key} = {v.Text}");
        r.Detail($"  ({snap.Reg.Count} valores de registro y {snap.Files.Count} archivos vigilados)");
    }

    // ------------------------------------------------------------------ utilidades

    static void Place(LcWindow w, int slot) => Native.MoveWindow(w.Hwnd, 40, 60 + slot * 280, 900, 220, true);

    static bool WaitTextBlock(LcWindow w, int ms)
    {
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < ms) { if (w.HasTextBlock()) return true; Thread.Sleep(200); }
        return w.HasTextBlock();
    }

    // Espera a que cada ventana muestre texto claramente en el idioma pedido. Devuelve los ms medidos con «clock»
    // (o desde la llamada) para cada ventana, o -1 si no ocurrió antes del límite. «last» recibe sus últimas palabras.
    static long[] WaitLang(IReadOnlyList<LcWindow> ws, string lang, int timeoutMs, Stopwatch? clock, out string[] last)
    {
        clock ??= Stopwatch.StartNew();
        var limit = clock.ElapsedMilliseconds + timeoutMs;
        var res = Enumerable.Repeat(-1L, ws.Count).ToArray();
        var prev = ws.Select(w => w.Text()).ToArray();
        var changes = new int[ws.Count];
        last = new string[ws.Count];
        while (clock.ElapsedMilliseconds < limit && res.Any(x => x < 0))
        {
            for (int i = 0; i < ws.Count; i++)
            {
                if (res[i] >= 0) continue;
                var t = ws[i].Text();
                if (t != prev[i]) { changes[i]++; prev[i] = t; }
                if (changes[i] >= 3 && Lang.Is(t, lang)) res[i] = clock.ElapsedMilliseconds;
            }
            Thread.Sleep(100);
        }
        for (int i = 0; i < ws.Count; i++) last[i] = string.Join(' ', Lang.Tail(ws[i].Text(), 14));
        return res;
    }

    static string Ms(long ms) => ms < 0 ? "no apareció" : $"{ms / 1000.0:0.0} s";

    // ------------------------------------------------------------------ P1

    LcWindow? P1()
    {
        r.Title("P1 · Dos instancias de Live Captions a la vez");
        if (!File.Exists(Lc.ExePath)) { r.Result("P1 · Dos instancias", "no se puede probar: falta LiveCaptions.exe"); return null; }
        Lc.KillAll();
        Thread.Sleep(1500);

        var sw = Stopwatch.StartNew();
        var p1 = Lc.Start();
        var w1 = Lc.WaitWindow(_ => true, 20000);
        if (p1 == null || w1 == null) { r.Result("P1 · Dos instancias", "Live Captions no abrió su ventana en 20 s"); return null; }
        r.Line($"Primera instancia: ventana a los {sw.ElapsedMilliseconds} ms (proceso iniciado {p1.Id}, ventana del proceso {w1.Pid}).");
        if (!WaitTextBlock(w1, 15000))
        {
            r.Detail(Lc.Dump(w1.Pid));
            r.Result("Live Captions", "la ventana no muestra subtítulos; ábralo con Windows + Ctrl + L, complete su configuración y repita la prueba");
            return null;
        }
        r.Line($"Subtítulos listos a los {sw.ElapsedMilliseconds} ms.");
        a = w1;
        Place(a, 0);
        r.Detail("--- Árbol de la ventana de Live Captions ---");
        r.Detail(Lc.Dump(a.Pid));

        Thread.Sleep(1500);
        var p2 = Lc.Start();
        Thread.Sleep(7000);
        var procs = Lc.Processes();
        var wins = Lc.Windows();
        r.Line($"Tras la segunda apertura: {procs.Length} procesos LiveCaptions ({string.Join(", ", procs.Select(p => p.Id))}), " +
               $"{wins.Count} ventanas (procesos {string.Join(", ", wins.Select(w => w.Pid))}).");
        if (p2 != null)
        {
            p2.Refresh();
            r.Line($"El proceso de la segunda apertura (pid {p2.Id}) {(p2.HasExited ? $"terminó con código {p2.ExitCode}" : "sigue abierto")}.");
        }

        if (wins.Count >= 2)
        {
            var b = wins.First(w => w.Hwnd != a.Hwnd);
            var where = b.Pid == a.Pid ? "en el mismo proceso" : "en procesos distintos";
            r.Result("P1 · Dos instancias", $"SÍ: {wins.Count} ventanas de Live Captions abiertas a la vez, {where}");
            Place(b, 1);
            if (!WaitTextBlock(b, 10000)) r.Line("La segunda ventana no muestra el texto de subtítulos.");
            return b;
        }
        if (!a.Alive || wins.Count == 0)
        {
            r.Result("P1 · Dos instancias", "NO: la segunda apertura cerró la primera (funciona como Windows + Ctrl + L)");
            Reopen();
        }
        else r.Result("P1 · Dos instancias", "NO: Windows mantuvo una sola ventana de Live Captions");
        return null;
    }

    // Cierra todo y abre una sola instancia (A). Devuelve el tiempo hasta que muestra subtítulos, o -1.
    long Reopen(Stopwatch? clock = null)
    {
        clock ??= Stopwatch.StartNew();
        Lc.KillAll();
        Thread.Sleep(500);
        Lc.Start();
        var w = Lc.WaitWindow(_ => true, 20000);
        if (w == null || !WaitTextBlock(w, 15000)) { r.Line("Live Captions no volvió a abrirse."); a = null; return -1; }
        a = w;
        Place(a, 0);
        return clock.ElapsedMilliseconds;
    }

    // ------------------------------------------------------------------ idioma inicial

    bool Baseline()
    {
        r.Title("Idioma actual de Live Captions");
        var ok = new Dictionary<string, long>();
        foreach (var lang in new[] { "en", "es" })
        {
            var sampler = new Sampler();
            var clock = Stopwatch.StartNew();
            tts.Start(lang);
            var t = WaitLang(new[] { a! }, lang, 25000, clock, out var last)[0];
            if (lang == "en") r.Result("P5 · Consumo con una instancia", sampler.Finish());
            tts.Stop();
            ok[lang] = t;
            r.Line($"Frases en {Lang.Name(lang)}: texto en {Lang.Name(lang)} {(t < 0 ? "no apareció en 25 s" : $"a los {Ms(t)}")}. Últimas palabras: «{last[0]}»");
            Thread.Sleep(2000);
        }
        if (ok["en"] < 0 && ok["es"] < 0)
        {
            r.Result("Idioma de Live Captions", "no transcribió las frases de prueba; revise el volumen y que el sonido salga por la salida predeterminada");
            return false;
        }
        if (ok["en"] >= 0 && ok["es"] >= 0) r.Line("Live Captions escribió bien en los dos idiomas: puede que reconozca ambos.");
        l0 = cur = ok["en"] >= 0 && (ok["es"] < 0 || ok["en"] <= ok["es"]) ? "en" : "es";
        baselineMs = ok[cur];
        r.Result("Idioma de Live Captions al empezar", $"{Lang.Name(l0)} (texto correcto a los {Ms(baselineMs)} de empezar a sonar; sirve de referencia)");
        return true;
    }

    // ------------------------------------------------------------------ P2

    void P2(LcWindow b)
    {
        r.Title("P2 · Un idioma distinto en cada instancia");
        var l1 = Lang.Other(l0);
        var s0 = Snap.Take();
        r.Line($"Se intenta poner la ventana de abajo (B) en {Lang.Name(l1)} sin tocar la de arriba (A).");
        if (Lc.SwitchLanguage(b, l1, r, dump: true) < 0)
            Prompt($"No se pudo automatizar. En la ventana de Live Captions de ABAJO abra Ajustes (engranaje) › Cambiar idioma, elija {Lang.Name(l1)}, pulse Continuar y después pulse Enter aquí.");
        Thread.Sleep(3000);
        var diff = Snap.Diff(s0, Snap.Take());
        r.Detail("--- Cambios al cambiar el idioma de B ---");
        foreach (var d in diff) r.Detail(d);

        var both = new[] { a!, b };
        var sampler = new Sampler();
        var got = new Dictionary<string, long[]>();
        foreach (var lang in new[] { l0, l1 })
        {
            var clock = Stopwatch.StartNew();
            tts.Start(lang);
            got[lang] = WaitLang(both, lang, 25000, clock, out var last);
            tts.Stop();
            r.Line($"Frases en {Lang.Name(lang)}: A {Ms(got[lang][0])} «{last[0]}» · B {Ms(got[lang][1])} «{last[1]}»");
            Thread.Sleep(2000);
        }
        r.Result("P5 · Consumo con dos instancias", sampler.Finish());

        bool aKeeps = got[l0][0] >= 0, aMoved = got[l1][0] >= 0 && got[l0][0] < 0, bNew = got[l1][1] >= 0;
        string verdict;
        if (aKeeps && bNew) verdict = $"SÍ: A siguió en {Lang.Name(l0)} y B escribió en {Lang.Name(l1)}, a la vez";
        else if (aMoved && bNew) verdict = $"NO: al cambiar B, A también pasó a {Lang.Name(l1)} (el idioma es común)";
        else if (!bNew) verdict = $"NO: B no llegó a escribir en {Lang.Name(l1)}";
        else verdict = "resultado mixto (ver el registro)";
        r.Result("P2 · Un idioma por instancia", verdict);
        if (aMoved) cur = l1;

        // Cerrar B y seguir solo con A.
        if (b.Pid != a!.Pid) Lc.Kill(b.Pid);
        else
        {
            try { if (b.El.TryGetCurrentPattern(WindowPattern.Pattern, out var wp)) ((WindowPattern)wp).Close(); } catch { /* ya cerrada */ }
        }
        Thread.Sleep(1500);
        if (!a.Alive) Reopen();
    }

    // ------------------------------------------------------------------ P4

    // Cambia de idioma por el menú: ida y vuelta dos veces, con la ventana visible. Devuelve los ajustes candidatos.
    (List<(Snap.Value A, Snap.Value B)> Keys, string LangA, string LangB)? P4Menu()
    {
        r.Title("P4 · Cambio de idioma por el menú (ventana visible)");
        if (a == null) return null;
        var langA = cur;
        var langB = Lang.Other(cur);
        var snaps = new List<Snap> { Snap.Take() };
        for (int i = 0; i < 4; i++)
        {
            var target = Lang.Other(cur);
            tts.Start(target);
            Thread.Sleep(2500); // como en una llamada: ya se habla el otro idioma cuando empieza el cambio
            var clock = Stopwatch.StartNew();
            var auto = Lc.SwitchLanguage(a, target, r, dump: i == 0);
            if (auto < 0)
            {
                tts.Stop();
                break;
            }
            var t = WaitLang(new[] { a }, target, 30000, clock, out var last)[0];
            tts.Stop();
            r.Line($"{Lang.Name(cur)} → {Lang.Name(target)}: menú recorrido en {auto} ms; texto en {Lang.Name(target)} a los {Ms(t)}. «{last[0]}»");
            if (t < 0) break;
            switchTimes.Add(t);
            cur = target;
            Thread.Sleep(1500);
            snaps.Add(Snap.Take());
        }

        if (switchTimes.Count > 0)
        {
            var sorted = switchTimes.OrderBy(x => x).ToList();
            var median = sorted[sorted.Count / 2];
            var extra = baselineMs >= 0 ? $"; restando la referencia de {Ms(baselineMs)}, el cambio en sí cuesta unos {Ms(Math.Max(0, median - baselineMs))}" : "";
            r.Result("P4 · Vía A, menú automatizado", $"{switchTimes.Count} cambios; texto en el nuevo idioma a los {string.Join(", ", switchTimes.Select(Ms))} (mediana {Ms(median)}{extra})");
        }
        else r.Result("P4 · Vía A, menú automatizado", "no se pudo automatizar el menú de Live Captions (el árbol de controles queda en el informe)");

        // Fotos del ajuste: A, B, A. Si la automatización no llegó, se pide el cambio a mano.
        if (snaps.Count < 3)
        {
            langA = cur; langB = Lang.Other(cur);
            Prompt($"En Live Captions abra Ajustes (engranaje) › Cambiar idioma, compruebe que está elegido {Lang.Name(langA)} (elíjalo si no), y pulse Enter aquí.");
            Thread.Sleep(2000);
            snaps = new List<Snap> { Snap.Take() };
            Prompt($"Ahora cambie a {Lang.Name(langB)} del mismo modo, pulse Continuar y después pulse Enter aquí.");
            Thread.Sleep(2000); snaps.Add(Snap.Take());
            Prompt($"Por último vuelva a {Lang.Name(langA)} y pulse Enter aquí.");
            Thread.Sleep(2000); snaps.Add(Snap.Take());
            cur = langA;
        }
        if (snaps.Count < 3) { r.Result("P4 · Dónde se guarda el idioma", "no se pudo averiguar"); return null; }

        r.Detail("--- Cambios entre la primera foto y la segunda (cambio de idioma) ---");
        foreach (var d in Snap.Diff(snaps[0], snaps[1])) r.Detail(d);
        var keys = Snap.LanguageKeys(snaps[0], snaps[1], snaps[2]);
        if (keys.Count == 0)
            r.Result("P4 · Dónde se guarda el idioma", "no está en el registro vigilado (los archivos que cambiaron figuran en el informe)");
        else
            r.Result("P4 · Dónde se guarda el idioma", string.Join("; ", keys.Select(k => $@"HKCU\{k.A.SubKey}|{k.A.Name} ({Lang.Name(langA)} = {k.A.Text}, {Lang.Name(langB)} = {k.B.Text})")));
        return (keys, langA, langB);
    }

    // Igual, con la ventana oculta como la tendrá la aplicación.
    void P4Hidden()
    {
        if (a == null || switchTimes.Count == 0) return;
        r.Title("P4 · Cambio de idioma con la ventana oculta");
        Native.Hide(a.Hwnd);
        Thread.Sleep(1000);
        var target = Lang.Other(cur);
        tts.Start(target);
        Thread.Sleep(2500);
        var clock = Stopwatch.StartNew();
        var auto = Lc.SwitchLanguage(a, target, r, dump: false);
        long t = -1;
        string tail = "";
        if (auto >= 0) { t = WaitLang(new[] { a }, target, 30000, clock, out var last)[0]; tail = last[0]; }
        tts.Stop();
        Native.Restore(a.Hwnd);
        Place(a, 0);
        if (t >= 0) cur = target;
        r.Result("P4 · Con la ventana oculta", auto < 0 ? "el menú no se pudo recorrer con la ventana oculta" : $"menú en {auto} ms; texto en {Lang.Name(target)} a los {Ms(t)} «{tail}»");
        Thread.Sleep(1500);
    }

    // Vía B: escribir el ajuste del idioma y reabrir Live Captions.
    void P4Restart((List<(Snap.Value A, Snap.Value B)> Keys, string LangA, string LangB)? found)
    {
        if (found == null || found.Value.Keys.Count == 0)
        {
            r.Result("P4 · Vía B, ajuste y reapertura", "no se probó: no se encontró dónde se guarda el idioma");
            return;
        }
        r.Title("P4 · Cambio de idioma escribiendo el ajuste y reabriendo Live Captions");
        var (keys, langA, langB) = found.Value;
        var times = new List<string>();
        foreach (var target in new[] { Lang.Other(cur), Lang.Other(Lang.Other(cur)) })
        {
            tts.Start(target);
            Thread.Sleep(1500);
            var clock = Stopwatch.StartNew();
            Snap.Apply(keys.Select(k => target == langA ? k.A : k.B));
            var open = Reopen(clock);
            long t = -1;
            string tail = "";
            if (open >= 0 && a != null) { t = WaitLang(new[] { a }, target, 30000, clock, out var last)[0]; tail = last[0]; }
            tts.Stop();
            r.Line($"→ {Lang.Name(target)}: ventana lista a los {Ms(open)}; texto en {Lang.Name(target)} a los {Ms(t)}. «{tail}»");
            times.Add($"{Lang.Name(target)} {Ms(t)}");
            if (t >= 0) cur = target;
            Thread.Sleep(1500);
        }
        r.Result("P4 · Vía B, ajuste y reapertura", string.Join("; ", times));
    }

    // ------------------------------------------------------------------ cierre

    void Cleanup()
    {
        r.Title("Cierre");
        tts.Stop();
        if (a != null && cur != l0)
        {
            r.Line($"Se devuelve Live Captions a {Lang.Name(l0)}.");
            if (Lc.SwitchLanguage(a, l0, r, dump: false) < 0)
                Prompt($"Por favor, vuelva a poner Live Captions en {Lang.Name(l0)} (Ajustes › Cambiar idioma) y pulse Enter.");
            Thread.Sleep(2000);
        }
        Lc.KillAll();
        r.Line("Live Captions quedó cerrado; puede abrirlo de nuevo con Windows + Ctrl + L.");
    }
}
