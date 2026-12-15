using System.Diagnostics;
using System.Text;

namespace InterpreterPro;

// Dos Live Captions a la vez, ocultas: una en inglés y otra en español. Un hilo propio lee el texto de cada ventana
// cada 40 ms y avisa cuando cambia. Live Captions se abre una vez (tarda unos segundos) y queda abierta mientras
// el programa esté abierto; al cerrarlo se cierran las dos y se devuelve el idioma que tenía la persona.
internal sealed class LcPair : IDisposable
{
    static readonly Dictionary<string, string> Code = new() { ["en"] = "en-US", ["es"] = "es-MX" };

    // (idioma, texto completo de la ventana, es texto de antes de empezar)
    public event Action<string, string, bool>? Text;
    // (estado: starting | ready | error | stopped, detalle)
    public event Action<string, string>? Status;

    readonly Dictionary<string, LcWindow> windows = new();
    readonly Dictionary<string, string> last = new();
    readonly object gate = new();
    readonly StreamWriter? log;
    readonly Stopwatch clock = Stopwatch.StartNew();
    string? origLang;
    Thread? thread;
    volatile bool forwarding, disposed;
    public string State { get; private set; } = "stopped";
    public string Detail { get; private set; } = "";

    public LcPair(string? logPath)
    {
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
            if (thread == null)
            {
                SetState("starting", "");
                thread = new Thread(Run) { IsBackground = true, Name = "Live Captions" };
                thread.SetApartmentState(ApartmentState.MTA);
                thread.Start();
            }
            else if (State == "ready") { SetState("ready", Detail); SendBaseline(); }
            forwarding = true;
        }
    }

    // Deja de enviar texto (Live Captions sigue abierta para la próxima vez).
    public void Stop() { forwarding = false; }

    void SetState(string state, string detail)
    {
        State = state; Detail = detail;
        Status?.Invoke(state, detail);
    }

    // Texto que cada ventana ya mostraba al empezar: la página lo descarta.
    void SendBaseline()
    {
        foreach (var (lang, text) in last.ToArray()) Text?.Invoke(lang, text, true);
    }

    void Run()
    {
        try
        {
            if (!Open()) return;
            lock (gate) { SetState("ready", windows.Count == 2 ? "inglés y español" : "solo " + string.Join(", ", windows.Keys)); if (forwarding) SendBaseline(); }
            Poll();
        }
        catch (Exception ex) { SetState("error", ex.Message); }
    }

    static bool IsAppObject(string name) =>
        name.Contains("BaseNamedObjects", StringComparison.OrdinalIgnoreCase) || name.Contains("AppContainerNamedObjects", StringComparison.OrdinalIgnoreCase);

    bool Open()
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

    void Poll()
    {
        while (!disposed)
        {
            foreach (var (lang, w) in windows.ToArray())
            {
                var text = w.Caption();
                if (text == null) continue;
                if (last.TryGetValue(lang, out var prev) && prev == text) continue;
                last[lang] = text;
                log?.WriteLine($"{clock.ElapsedMilliseconds}\t{lang}\t{text.Replace("\\", "\\\\").Replace("\r", "").Replace("\n", "\\n").Replace("\t", " ")}");
                if (forwarding) Text?.Invoke(lang, text, false);
            }
            if (windows.Values.Any(w => !w.Alive))
            {
                SetState("error", "se cerró una de las Live Captions");
                return;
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
        thread?.Join(2000);
        foreach (var w in windows.Values)
        {
            try { Process.GetProcessById(w.Pid).Kill(); } catch { /* ya cerrada */ }
        }
        if (origLang != null) { try { Lc.WriteLanguage(origLang); } catch { /* sin acceso */ } }
        log?.Dispose();
    }
}
