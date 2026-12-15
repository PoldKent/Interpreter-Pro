using System.Diagnostics;
using System.Text;

namespace InterpreterPro;

// Dos Live Captions a la vez, ocultas: una en inglés y otra en español. Un hilo propio lee el texto de cada ventana
// cada 40 ms y avisa cuando cambia. Live Captions se abre al pulsar Empezar (tarda unos segundos). Al pulsar Detener
// sigue abierta CloseAfter por si se vuelve a empezar enseguida; después se cierran las dos, porque cada una
// transcribe todo el sonido del equipo y, abiertas sin usarse, vuelven lento un equipo modesto (programa 0.5.1).
// Al cerrar el programa también se cierran y se devuelve el idioma que tenía la persona.
internal sealed class LcPair : IDisposable
{
    static readonly Dictionary<string, string> Code = new() { ["en"] = "en-US", ["es"] = "es-MX" };

    // (idioma, texto completo de la ventana, es texto de antes de empezar)
    public event Action<string, string, bool>? Text;
    // (estado: starting | ready | error | stopped, detalle)
    public event Action<string, string>? Status;

    static readonly TimeSpan CloseAfter = TimeSpan.FromMinutes(2);
    // Comprobar si las ventanas siguen abiertas cuesta una consulta a cada una: basta una vez por segundo.
    const int AliveEveryMs = 1000;

    // Ventanas de la apertura en curso. Cada apertura tiene su número (gen): al cerrar se cambia y el hilo anterior
    // termina solo, aunque aún estuviera abriéndolas.
    Dictionary<string, LcWindow> windows = new();
    int gen;
    readonly System.Threading.Timer closeTimer;
    readonly object gate = new();
    readonly StreamWriter? log;
    readonly Stopwatch clock = Stopwatch.StartNew();
    string? origLang;
    Thread? thread;
    volatile bool forwarding, disposed, rebase;
    public string State { get; private set; } = "stopped";
    public string Detail { get; private set; } = "";

    public LcPair(string? logPath)
    {
        closeTimer = new System.Threading.Timer(_ => CloseIdle());
        if (logPath == null) return;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(logPath)!);
            log = new StreamWriter(logPath, false, new UTF8Encoding(false)) { AutoFlush = true };
            log.WriteLine("ms\tidioma\ttexto");
        }
        catch { log = null; }
    }

    // Empieza a enviar el texto. La primera vez abre las dos Live Captions (en su propio hilo).
    public void Start()
    {
        lock (gate)
        {
            if (disposed) return;
            closeTimer.Change(Timeout.Infinite, Timeout.Infinite);
            if (thread == null)
            {
                SetState("starting", "");
                var g = gen;
                thread = new Thread(() => Run(g)) { IsBackground = true, Name = "Live Captions" };
                thread.SetApartmentState(ApartmentState.MTA);
                thread.Start();
            }
            else if (State == "ready") SetState("ready", Detail);
            // El hilo lee primero lo que ya muestra cada ventana y se lo envía a la página como texto de antes.
            rebase = true;
            forwarding = true;
        }
    }

    // Deja de enviar texto. Live Captions sigue abierta un rato para la próxima vez y luego se cierra.
    public void Stop()
    {
        lock (gate)
        {
            forwarding = false;
            if (!disposed && thread != null) closeTimer.Change(CloseAfter, Timeout.InfiniteTimeSpan);
        }
    }

    // Sin usarse desde hace CloseAfter: se cierran las dos Live Captions. La próxima vez que se pulse Empezar se
    // vuelven a abrir (mientras tanto el texto en vivo lo escribe Interpreter Pro).
    void CloseIdle()
    {
        List<LcWindow> open;
        lock (gate)
        {
            if (disposed || forwarding || thread == null) return;
            gen++;
            thread = null;
            open = windows.Values.ToList();
            windows = new();
            SetState("stopped", "");
        }
        Kill(open);
        if (origLang != null) { try { Lc.WriteLanguage(origLang); } catch { /* sin acceso */ } }
    }

    static void Kill(IEnumerable<LcWindow> list)
    {
        foreach (var w in list)
        {
            try { Process.GetProcessById(w.Pid).Kill(); } catch { /* ya cerrada */ }
        }
    }

    void SetState(string state, string detail)
    {
        State = state; Detail = detail;
        Status?.Invoke(state, detail);
    }

    void Run(int g)
    {
        try
        {
            var opened = new Dictionary<string, LcWindow>();
            var ok = Open(opened);
            lock (gate)
            {
                // Se cerró (o se cerró el programa) mientras se abrían: estas ventanas ya no se usan.
                if (g != gen || disposed) { Kill(opened.Values); return; }
                if (!ok) return;
                windows = opened;
                SetState("ready", opened.Count == 2 ? "inglés y español" : "solo " + string.Join(", ", opened.Keys));
                rebase = true;
            }
            Poll(g, opened);
        }
        catch (Exception ex) { SetState("error", ex.Message); }
    }

    static bool IsAppObject(string name) =>
        name.Contains("BaseNamedObjects", StringComparison.OrdinalIgnoreCase) || name.Contains("AppContainerNamedObjects", StringComparison.OrdinalIgnoreCase);

    bool Open(Dictionary<string, LcWindow> windows)
    {
        if (!Lc.Exists) { SetState("error", "este equipo no tiene Live Captions (necesita Windows 11)"); return false; }
        origLang = Lc.ReadLanguage();
        Lc.KillAll();

        // Instancia 1: inglés.
        Lc.WriteLanguage(Code["en"]);
        Thread.Sleep(300);
        if (Lc.Start() == null) { SetState("error", "no se pudo abrir Live Captions"); return false; }
        var w1 = Lc.WaitWindow(_ => true, 20000);
        if (w1 == null) { SetState("error", "Live Captions no abrió su ventana"); return false; }
        Lc.Hide(w1.Hwnd);
        Lc.WaitReady(w1);
        windows["en"] = w1;

        // Se cierran los objetos de instancia única de la primera (el mutex primero) y se abre la segunda en español.
        var hs = Win.NamedHandles(w1.Pid, out _);
        var own = hs?.Where(h => h.Type is "Mutant" or "Event" or "Semaphore" or "Section" && IsAppObject(h.Name)).ToList()
                  ?? new List<Win.Handle>();
        foreach (var h in own.Where(h => h.Type == "Mutant")) Win.CloseRemote(w1.Pid, h.Value);
        Lc.WriteLanguage(Code["es"]);
        Thread.Sleep(300);
        LcWindow? w2 = null;
        if (Lc.Start() != null) w2 = Lc.WaitWindow(x => x.Pid != w1.Pid, 12000);
        if (w2 == null && w1.Alive)
        {
            foreach (var h in own.Where(h => h.Type != "Mutant")) Win.CloseRemote(w1.Pid, h.Value);
            if (w1.Alive && Lc.Start() != null) w2 = Lc.WaitWindow(x => x.Pid != w1.Pid, 12000);
        }
        if (!w1.Alive) { windows.Remove("en"); }
        if (w2 != null)
        {
            Lc.Hide(w2.Hwnd);
            Lc.WaitReady(w2);
            windows["es"] = w2;
        }
        // La segunda lee el idioma al abrirse: se devuelve el de la persona para su uso normal de Live Captions.
        if (origLang != null) Lc.WriteLanguage(origLang);
        if (windows.Count == 0) { SetState("error", "no se pudieron abrir las dos Live Captions"); return false; }
        return true;
    }

    void Poll(int g, Dictionary<string, LcWindow> windows)
    {
        var last = new Dictionary<string, string>();
        var aliveAt = clock.ElapsedMilliseconds;
        while (!disposed && g == gen)
        {
            // Detenida: no se lee nada (cada lectura es una consulta a otro proceso), solo se espera a Empezar o al cierre.
            if (!forwarding) { Thread.Sleep(200); continue; }
            if (rebase)
            {
                // Al empezar: el texto que cada ventana ya mostraba es de antes y la página lo descarta.
                rebase = false;
                foreach (var (lang, w) in windows)
                {
                    var before = w.Caption();
                    if (before == null) continue;
                    last[lang] = before;
                    Text?.Invoke(lang, before, true);
                }
            }
            foreach (var (lang, w) in windows)
            {
                var text = w.Caption();
                if (text == null) continue;
                if (last.TryGetValue(lang, out var prev) && prev == text) continue;
                last[lang] = text;
                log?.WriteLine($"{clock.ElapsedMilliseconds}\t{lang}\t{text.Replace("\\", "\\\\").Replace("\r", "").Replace("\n", "\\n").Replace("\t", " ")}");
                if (forwarding) Text?.Invoke(lang, text, false);
            }
            if (clock.ElapsedMilliseconds - aliveAt >= AliveEveryMs)
            {
                aliveAt = clock.ElapsedMilliseconds;
                if (windows.Values.Any(w => !w.Alive))
                {
                    lock (gate) { if (g == gen) SetState("error", "se cerró una de las Live Captions"); }
                    return;
                }
            }
            Thread.Sleep(40);
        }
    }

    public void Dispose()
    {
        lock (gate)
        {
            if (disposed) return;
            disposed = true;
            forwarding = false;
        }
        closeTimer.Dispose();
        thread?.Join(2000);
        Kill(windows.Values);
        if (origLang != null) { try { Lc.WriteLanguage(origLang); } catch { /* sin acceso */ } }
        log?.Dispose();
    }
}
