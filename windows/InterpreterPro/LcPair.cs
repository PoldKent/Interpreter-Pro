using System.Diagnostics;
using System.Text;

namespace InterpreterPro;

// Dos Live Captions a la vez, ocultas: una en inglés y otra en español. Un hilo propio lee el texto de cada ventana
// cada 40 ms y avisa cuando cambia. Live Captions se abre al pulsar Empezar (tarda unos segundos). Al pulsar Detener
// sigue abierta CloseAfter por si se vuelve a empezar enseguida; después se cierran las dos, porque cada una
// transcribe todo el sonido del equipo y, abiertas sin usarse, vuelven lento un equipo modesto (programa 0.5.1).
// Al cerrar el programa también se cierran y se devuelve el idioma que tenía la persona. Si la persona tenía su propia
// Live Captions abierta, se cierra al empezar y se le vuelve a abrir cuando se cierran las ocultas: al salir, tras
// CloseAfter sin usarse o si no se pudieron abrir.
// Con un solo idioma elegido en la página (programa 0.9) se abre solo la de ese idioma, y la Live Captions de la
// persona no se cierra: puede seguir usándola, por ejemplo, en el otro idioma.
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
    // Qué oye Live Captions (AudioCaptureMode). origMode: el valor de la persona, que se devuelve al cerrarlas;
    // wantMode: el que pide la página (0 = no se toca); openedMode: con el que se abrieron las actuales.
    int? origMode;
    bool origModeRead;
    int wantMode, openedMode;
    // Idioma pedido por la página («en», «es» o «» = los dos) y con el que se abrieron las actuales.
    string wantLang = "", openedLang = "";
    // «Live Captions no oye la conversación»: tras abrirlas, se activa además la casilla del micrófono en las
    // compilaciones de Windows 11 que aún no tienen AudioCaptureMode.
    bool fixMic;
    Thread? thread;
    volatile bool forwarding, disposed, rebase;
    // La persona tenía Live Captions abierta (a la vista) antes de que se abrieran las ocultas.
    bool userHadLc;
    // Con un solo idioma: procesos de la Live Captions de la persona, que siguen abiertos y nunca se cierran.
    readonly HashSet<int> userPids = new();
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
    // mode: qué debe oír Live Captions (1 sonido del equipo, 2 micrófono, 3 los dos; 0 = como la tenga la persona).
    // Si ya estaban abiertas oyendo otra cosa, se vuelven a abrir.
    // lang: «en» o «es» para abrir solo la de ese idioma; otro valor, las dos.
    public void Start(int mode = 0, string? lang = null)
    {
        lock (gate)
        {
            if (disposed) return;
            closeTimer.Change(Timeout.Infinite, Timeout.Infinite);
            if (mode is >= 1 and <= 3) wantMode = mode;
            wantLang = lang is "en" or "es" ? lang : "";
            if (thread != null && ((wantMode != 0 && openedMode != wantMode) || openedLang != wantLang)) ReopenLocked();
            else if (thread == null) Launch();
            else if (State == "error") ReopenLocked();
            else if (State == "ready") SetState("ready", Detail);
            // El hilo lee primero lo que ya muestra cada ventana y se lo envía a la página como texto de antes.
            rebase = true;
            forwarding = true;
        }
    }

    // Live Captions no oye la conversación: se le activan el sonido del equipo y el micrófono y se vuelven a abrir.
    public void Fix()
    {
        lock (gate)
        {
            if (disposed) return;
            wantMode = 3;
            fixMic = true;
            ReopenLocked();
            rebase = true;
            forwarding = true;
        }
    }

    // Se vuelven a abrir las dos (después de un error, o con otro ajuste de qué oír).
    public void Restart()
    {
        lock (gate)
        {
            if (disposed) return;
            ReopenLocked();
            rebase = true;
            forwarding = true;
        }
    }

    void Launch(Thread? previous = null)
    {
        SetState("starting", "");
        var g = gen;
        // Si la apertura anterior aún estaba en curso, se espera a que termine (abandona sola al ver otro gen).
        thread = new Thread(() => { previous?.Join(20000); Run(g); }) { IsBackground = true, Name = "Live Captions" };
        thread.SetApartmentState(ApartmentState.MTA);
        thread.Start();
    }

    // Con gate tomado: se cierran las actuales (el hilo anterior termina solo al cambiar gen) y se abren de nuevo.
    void ReopenLocked()
    {
        closeTimer.Change(Timeout.Infinite, Timeout.Infinite);
        gen++;
        var open = windows.Values.ToList();
        var previous = thread;
        windows = new();
        thread = null;
        Kill(open);
        Launch(previous);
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
        RestoreUserSettings();
        ReopenUserLc();
    }

    // Si la persona tenía su Live Captions abierta, se le vuelve a abrir (con su idioma, ya devuelto).
    void ReopenUserLc()
    {
        bool again;
        lock (gate) { again = userHadLc; userHadLc = false; }
        if (again) Lc.Start();
    }

    // No se pudieron abrir: se cierran las que quedaron y la persona recupera su Live Captions y sus ajustes.
    void GiveBack(Dictionary<string, LcWindow> opened)
    {
        Kill(opened.Values);
        int[] user;
        lock (gate) user = userPids.ToArray();
        try { Lc.KillAll(user); } catch { /* */ }
        RestoreUserSettings();
        ReopenUserLc();
    }

    // Se devuelven el idioma y lo que oía Live Captions según los tenía la persona.
    void RestoreUserSettings()
    {
        if (origLang != null) { try { Lc.WriteLanguage(origLang); } catch { /* sin acceso */ } }
        if (origModeRead && openedMode != 0) { try { Lc.WriteCaptureMode(origMode); } catch { /* sin acceso */ } }
    }

    static void Kill(IEnumerable<LcWindow> list)
    {
        foreach (var w in list)
        {
            // Solo si ese número de proceso sigue siendo una Live Captions: si se cerró sola, Windows puede haberlo
            // dado ya a otro programa.
            try
            {
                using var p = Process.GetProcessById(w.Pid);
                if (string.Equals(p.ProcessName, "LiveCaptions", StringComparison.OrdinalIgnoreCase)) p.Kill();
            }
            catch { /* ya cerrada */ }
        }
    }

    void SetState(string state, string detail)
    {
        State = state; Detail = detail;
        Status?.Invoke(state, detail);
    }

    void Run(int g)
    {
        var opened = new Dictionary<string, LcWindow>();
        try
        {
            var ok = Open(opened, g);
            var micNote = "";
            bool doFix;
            lock (gate) { doFix = fixMic && g == gen; if (doFix) fixMic = false; }
            if (ok && doFix && opened.Values.FirstOrDefault() is { } first)
            {
                // Compilaciones sin AudioCaptureMode: la casilla «Incluir audio del micrófono». Con el menú abierto en
                // la ventana oculta, se cierran las dos y se vuelven a abrir (así también la española lo oye).
                var r = Lc.EnsureMic(first, out var why);
                micNote = r switch
                {
                    Lc.MicResult.Activated => " · micrófono activado en Live Captions",
                    Lc.MicResult.AlreadyOn => " · micrófono ya activado en Live Captions",
                    _ => "",
                };
                log?.WriteLine($"{clock.ElapsedMilliseconds}\t-\tmicrófono: {r} {why}");
                Kill(opened.Values);
                opened.Clear();
                Thread.Sleep(500);
                lock (gate) { if (g != gen || disposed) return; }
                ok = Open(opened, g);
            }
            lock (gate)
            {
                // Se cerró (o se cerró el programa) mientras se abrían: estas ventanas ya no se usan.
                if (g != gen || disposed) { Kill(opened.Values); return; }
                if (ok)
                {
                    windows = opened;
                    SetState("ready", (opened.Count == 2 ? "inglés y español" : "solo " + (opened.ContainsKey("en") ? "inglés" : "español")) + micNote);
                    rebase = true;
                }
            }
            if (!ok) { GiveBack(opened); return; }
            Poll(g, opened);
        }
        catch (Exception ex)
        {
            // Las que se llegaron a abrir quedarían ocultas y sin usar.
            bool mine, stale;
            lock (gate) { mine = !ReferenceEquals(windows, opened); stale = g != gen || disposed; }
            if (mine) Kill(opened.Values);
            // Si nadie las está volviendo a abrir (ni se cierra el programa, que ya lo hace), la persona recupera su
            // Live Captions.
            if (!stale) GiveBack(opened);
            SetState("error", ex.Message);
        }
    }

    static bool IsAppObject(string name) =>
        name.Contains("BaseNamedObjects", StringComparison.OrdinalIgnoreCase) || name.Contains("AppContainerNamedObjects", StringComparison.OrdinalIgnoreCase);

    bool Stale(int g) { lock (gate) return g != gen || disposed; }

    bool Open(Dictionary<string, LcWindow> windows, int g)
    {
        if (Stale(g)) return false;
        if (!Lc.Exists) { SetState("error", "este equipo no tiene Live Captions (necesita Windows 11)"); return false; }
        // Se leen una sola vez: al volver a abrirlas, el registro puede tener todavía los valores del programa.
        origLang ??= Lc.ReadLanguage();
        if (!origModeRead) { origMode = Lc.ReadCaptureMode(); origModeRead = true; }
        int mode;
        string lang;
        lock (gate)
        {
            if (g != gen || disposed) return false;
            mode = wantMode;
            // Dentro del bloqueo, como Dispose: o no se cierra la Live Captions de la persona, o Dispose ya sabe que
            // tiene que volver a abrirla. Una oculta que quedó de antes no es suya.
            var user = Lc.Windows().Where(w => !Lc.IsHidden(w.Hwnd)).Select(w => w.Pid).ToList();
            lang = openedLang = wantLang;
            userPids.Clear();
            if (lang != "") userPids.UnionWith(user);
            else if (user.Count > 0) userHadLc = true;
            Lc.KillAll(userPids);
        }
        if (lang != "") BringBackUserLc();
        // Qué oye: lo lee cada Live Captions al abrirse. Se deja así mientras estén abiertas y se devuelve al cerrarlas.
        if (mode != 0) { try { Lc.WriteCaptureMode(mode); } catch { /* sin acceso */ } }
        openedMode = mode;
        try { return lang == "" ? OpenPair(windows, g) : OpenOne(windows, lang); }
        finally
        {
            // Cada Live Captions lee el idioma al abrirse: se devuelve el de la persona para su uso normal, también
            // si la apertura falló a medias.
            if (origLang != null) { try { Lc.WriteLanguage(origLang); } catch { /* sin acceso */ } }
        }
    }

    bool OpenPair(Dictionary<string, LcWindow> windows, int g)
    {
        // Instancia 1: inglés.
        var w1 = OpenNext("en", Array.Empty<int>(), out var started);
        if (w1 == null) { SetState("error", started ? "Live Captions no abrió su ventana" : "no se pudo abrir Live Captions"); return false; }
        windows["en"] = w1;
        if (Stale(g)) return false; // el hilo de Run cierra las que ya se abrieron
        var w2 = OpenNext("es", new[] { w1.Pid }, out _);
        if (!w1.Alive) windows.Remove("en");
        if (w2 != null) windows["es"] = w2;
        if (windows.Count == 0) { SetState("error", "no se pudieron abrir las dos Live Captions"); return false; }
        return true;
    }

    // Un solo idioma: solo la de ese idioma, junto a la que la persona tenga abierta a la vista (en el idioma que sea).
    bool OpenOne(Dictionary<string, LcWindow> windows, string lang)
    {
        int[] user;
        lock (gate) user = userPids.ToArray();
        var w = OpenNext(lang, user, out var started);
        if (w == null) { SetState("error", started ? "Live Captions no abrió su ventana" : "no se pudo abrir Live Captions"); return false; }
        windows[lang] = w;
        return true;
    }

    // Abre y oculta una Live Captions más en ese idioma, con las de `before` ya abiertas. Live Captions solo permite
    // una: se cierran antes los objetos de instancia única de las abiertas (el mutex primero; si no basta, el resto).
    static LcWindow? OpenNext(string lang, int[] before, out bool started)
    {
        var own = before.ToDictionary(pid => pid, pid =>
            Win.NamedHandles(pid, out _)?.Where(h => h.Type is "Mutant" or "Event" or "Semaphore" or "Section" && IsAppObject(h.Name)).ToList()
            ?? new List<Win.Handle>());
        foreach (var (pid, hs) in own)
            foreach (var h in hs.Where(h => h.Type == "Mutant")) Win.CloseRemote(pid, h.Value);
        Lc.WriteLanguage(Code[lang]);
        Thread.Sleep(300);
        LcWindow? w = null;
        started = Lc.Start() != null;
        if (started) w = Lc.WaitWindow(x => !before.Contains(x.Pid), before.Length == 0 ? 20000 : 12000);
        if (w == null && before.Length > 0 && before.All(Lc.Running))
        {
            foreach (var (pid, hs) in own)
                foreach (var h in hs.Where(h => h.Type != "Mutant")) Win.CloseRemote(pid, h.Value);
            if (before.All(Lc.Running) && Lc.Start() != null) w = Lc.WaitWindow(x => !before.Contains(x.Pid), 12000);
        }
        if (w == null) return null;
        Lc.Hide(w.Hwnd);
        Lc.WaitReady(w);
        return w;
    }

    // Al pasar de los dos idiomas a uno: la Live Captions de la persona, que se cerró para abrir las dos, vuelve ya.
    void BringBackUserLc()
    {
        lock (gate) { if (disposed || !userHadLc) return; }
        RestoreUserSettings();
        Thread.Sleep(300);
        if (Lc.Start() == null) return;
        var w = Lc.WaitWindow(x => !Lc.IsHidden(x.Hwnd), 12000);
        if (w == null) return;
        lock (gate) { userHadLc = false; userPids.Add(w.Pid); }
        Lc.WaitReady(w);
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
        Thread? t;
        lock (gate) t = thread;
        var finished = t == null || t.Join(2000);
        Kill(windows.Values);
        // Si se cierra el programa mientras aún se abrían, las que ya se abrieron no están en windows y el hilo
        // (de fondo) muere con el programa: se cierran todas. Al abrir ya se cerraron las de la persona.
        if (!finished) { int[] user; lock (gate) user = userPids.ToArray(); try { Lc.KillAll(user); } catch { /* */ } }
        RestoreUserSettings();
        ReopenUserLc();
        log?.Dispose();
    }
}
