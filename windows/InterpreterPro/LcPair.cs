using System.Diagnostics;
using System.Text;

namespace InterpreterPro;

// Dos Live Captions a la vez, ocultas: una en inglés y otra en español. Un hilo propio lee el texto de cada ventana
// cada 40 ms y avisa cuando cambia. Live Captions se abre una vez (tarda unos segundos) y queda abierta mientras
// el programa esté abierto; al cerrarlo se cierran las dos y se devuelve el idioma que tenía la persona. Si la persona
// tenía Live Captions abierta, se cierra al empezar (las ocultas no pueden abrirse junto a ella) y se vuelve a abrir al
// salir o si las ocultas no se pudieron abrir.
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
    readonly object logGate = new();
    // Procesos de Live Captions que abrió el programa: al cerrar se cierran todos, aunque aún no tengan ventana.
    readonly List<Process> started = new();
    readonly StreamWriter? log;
    readonly Stopwatch clock = Stopwatch.StartNew();
    string? origLang;
    Thread? thread;
    volatile bool forwarding, disposed;
    bool userHadLc, restored;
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
            if (!Open()) { RestoreUser(); return; }
            lock (gate) { SetState("ready", windows.Count == 2 ? "inglés y español" : "solo " + string.Join(", ", windows.Keys)); if (forwarding) SendBaseline(); }
            Poll();
        }
        catch (Exception ex)
        {
            if (disposed) return;
            SetState("error", ex.Message);
            RestoreUser();
        }
    }

    // Abre Live Captions y la anota, salvo si el programa ya se está cerrando.
    Process? StartLc()
    {
        lock (gate)
        {
            if (disposed) return null;
            var p = Lc.Start();
            if (p != null) started.Add(p);
            return p;
        }
    }

    // Cambia el idioma de Live Captions para la próxima instancia, salvo si ya se devolvió el de la persona (el programa
    // se está cerrando): así el idioma de la persona nunca queda cambiado.
    bool SetLang(string code)
    {
        lock (gate)
        {
            if (disposed || restored) return false;
            Lc.WriteLanguage(code);
            return true;
        }
    }

    // Cierra las Live Captions ocultas, devuelve el idioma de la persona y, si tenía Live Captions abierta, la reabre.
    void RestoreUser()
    {
        List<Process> procs;
        List<int> windowPids;
        lock (gate)
        {
            if (restored) return;
            restored = true;
            // Dentro del mismo bloqueo que SetLang: el hilo de apertura ya no puede volver a cambiar el idioma.
            if (origLang != null) { try { Lc.WriteLanguage(origLang); } catch { /* sin acceso */ } }
            procs = started.ToList();
            windowPids = windows.Values.Select(w => w.Pid).ToList();
        }
        // Los procesos que abrió el programa se cierran por su objeto, que nunca apunta a otro proceso aunque Windows
        // reutilice el número. Las ventanas que no salen de ahí, solo si siguen siendo Live Captions.
        foreach (var p in procs)
        {
            try { if (!p.HasExited) { p.Kill(); p.WaitForExit(3000); } } catch { /* ya cerrada */ }
        }
        foreach (var pid in windowPids.Except(procs.Select(SafeId)))
        {
            try
            {
                var p = Process.GetProcessById(pid);
                if (p.ProcessName.Equals("LiveCaptions", StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(3000); }
            }
            catch { /* ya cerrada */ }
        }
        if (userHadLc) Lc.Start();
    }

    static int SafeId(Process p) { try { return p.Id; } catch { return -1; } }

    static bool IsAppObject(string name) =>
        name.Contains("BaseNamedObjects", StringComparison.OrdinalIgnoreCase) || name.Contains("AppContainerNamedObjects", StringComparison.OrdinalIgnoreCase);

    bool Open()
    {
        if (!Lc.Exists) { SetState("error", "este equipo no tiene Live Captions (necesita Windows 11)"); return false; }
        // Dentro del mismo bloqueo que RestoreUser: si el programa se cierra a la vez, o no se cierra la Live Captions
        // de la persona, o RestoreUser ya sabe que tiene que reabrirla.
        lock (gate)
        {
            if (disposed || restored) return false;
            origLang = Lc.ReadLanguage();
            // Una Live Captions oculta que quedó de una vez anterior no es de la persona: no se vuelve a abrir.
            userHadLc = Lc.Windows().Any(w => !Lc.IsHidden(w.Hwnd));
            Lc.KillAll();
        }

        // Instancia 1: inglés.
        if (!SetLang(Code["en"])) return false;
        Thread.Sleep(300);
        if (StartLc() == null) { if (!disposed) SetState("error", "no se pudo abrir Live Captions"); return false; }
        var w1 = Lc.WaitWindow(_ => true, 20000);
        if (w1 == null) { SetState("error", "Live Captions no abrió su ventana"); return false; }
        Lc.Hide(w1.Hwnd);
        Lc.WaitReady(w1);
        lock (gate) { if (disposed) return false; windows["en"] = w1; }

        // Se cierran los objetos de instancia única de la primera (el mutex primero) y se abre la segunda en español.
        var hs = Win.NamedHandles(w1.Pid, out _);
        var own = hs?.Where(h => h.Type is "Mutant" or "Event" or "Semaphore" or "Section" && IsAppObject(h.Name)).ToList()
                  ?? new List<Win.Handle>();
        foreach (var h in own.Where(h => h.Type == "Mutant")) Win.CloseRemote(w1.Pid, h.Value);
        if (!SetLang(Code["es"])) return false;
        Thread.Sleep(300);
        LcWindow? w2 = null;
        if (StartLc() != null) w2 = Lc.WaitWindow(x => x.Pid != w1.Pid, 12000);
        if (w2 == null && w1.Alive && !disposed)
        {
            foreach (var h in own.Where(h => h.Type != "Mutant")) Win.CloseRemote(w1.Pid, h.Value);
            if (w1.Alive && StartLc() != null) w2 = Lc.WaitWindow(x => x.Pid != w1.Pid, 12000);
        }
        if (disposed) return false;
        if (!w1.Alive) { lock (gate) windows.Remove("en"); }
        if (w2 != null)
        {
            Lc.Hide(w2.Hwnd);
            Lc.WaitReady(w2);
            lock (gate) { if (disposed) return false; windows["es"] = w2; }
        }
        // La segunda lee el idioma al abrirse: se devuelve el de la persona para su uso normal de Live Captions.
        // Si Windows no deja escribirlo ahora, las dos ya están abiertas: se sigue y se vuelve a intentar al salir.
        if (origLang != null) { try { Lc.WriteLanguage(origLang); } catch { /* sin acceso */ } }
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
                lock (logGate) { if (!disposed) log?.WriteLine($"{clock.ElapsedMilliseconds}\t{lang}\t{text.Replace("\\", "\\\\").Replace("\r", "").Replace("\n", "\\n").Replace("\t", " ")}"); }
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
        // Si el hilo sigue abriendo Live Captions, StartLc ya no abre más y RestoreUser cierra las que abrió.
        RestoreUser();
        lock (logGate) log?.Dispose();
    }
}
