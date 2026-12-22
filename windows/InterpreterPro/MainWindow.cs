using System.Reflection;
using System.Text.Json;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace InterpreterPro;

// Ventana del programa: la aplicación web de Interpreter Pro dentro de WebView2 (el motor de Edge que traen Windows 10
// y 11), con la misma interfaz que en el navegador. La página y el programa se hablan con mensajes (js/lc-bridge.js):
// texto de Live Captions (solo Windows 11), audio de los altavoces (SpeakerCapture) y avisos de versión nueva (Updater).
internal sealed class MainWindow : Window
{
    static readonly Version AppVersion = Normalize(Assembly.GetExecutingAssembly().GetName().Version);
    static string Version => AppVersion.ToString(3);
    // Icono del programa (el mismo del ejecutable), para la barra de tareas y las ventanas.
    public static readonly System.Windows.Media.ImageSource? AppIcon = LoadIcon();
    static System.Windows.Media.ImageSource? LoadIcon()
    {
        try { return System.Windows.Media.Imaging.BitmapFrame.Create(new Uri("pack://application:,,,/InterpreterPro.ico")); }
        catch { return null; }
    }
    static Version Normalize(Version? v) => v == null ? new Version(0, 0, 0) : new Version(v.Major, v.Minor, Math.Max(0, v.Build));

    readonly WebView2 web = new();
    readonly LcPair lc;
    readonly SpeakerCapture speakers = new();
    readonly Updater updater = new(AppVersion);
    readonly string[] args;
    readonly Uri home;
    CoreWebView2Environment? env;
    // Ventanas flotantes abiertas: «» la principal y «es» la del español (con «En dos ventanas» en Ajustes).
    readonly Dictionary<string, FloatWindow> floats = new();
    bool restarting;
    // Avisos de Windows cuando se conecta, desconecta o cambia la salida de audio: la lista de Ajustes se actualiza sola.
    NAudio.CoreAudioApi.MMDeviceEnumerator? devEnum;
    NAudio.CoreAudioApi.MMDeviceNotificationClient? devWatch;
    System.Threading.Timer? devTimer;
    System.Threading.Timer? followTimer;
    // Empezar y detener los altavoces se hacen fuera del hilo de la ventana, pero en el orden en que los pide la
    // página: con dos Task.Run sueltos, un «detener» seguido de «empezar» (al cambiar de salida) podía ejecutarse al revés.
    Task speakerQueue = Task.CompletedTask;
    readonly object speakerQueueGate = new();

    public MainWindow(string url, string? logPath, string[] args)
    {
        home = new Uri(url);
        this.args = args;
        lc = new LcPair(logPath);
        Title = "Interpreter Pro";
        if (AppIcon != null) Icon = AppIcon;
        Width = 1200; Height = 800;
        MinWidth = 480; MinHeight = 360;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        Content = web;
        lc.Text += (lang, text, baseline) => Post(new { type = "lc", lang, text, baseline });
        lc.Status += (state, detail) => Post(new { type = "lc-status", state, detail });
        speakers.Samples += pcm => Post(new { type = "sys-pcm", d = Pcm(pcm) });
        speakers.Status += (state, detail) => Post(new { type = "sys-status", state, detail });
        updater.Status += (state, version, link, detail) => Post(new { type = "upd", state, version, url = link, detail });
        Loaded += async (_, _) => await Init();
        Closed += (_, _) =>
        {
            foreach (var f in floats.Values.ToList()) f.Close();
            devWatch?.Dispose();
            devEnum?.Dispose();
            devTimer?.Dispose();
            followTimer?.Dispose();
            speakers.Dispose();
            lc.Dispose();
            // Una versión nueva ya descargada se instala al cerrar, si no se instaló antes.
            if (!restarting && updater.ReadyVersion != null) updater.Apply();
            updater.Dispose();
        };
    }

    async Task Init()
    {
        try
        {
            // Los subtítulos trabajan con la ventana minimizada o tapada por la llamada: sin estas opciones, el motor
            // de Edge baja la prioridad de la página en segundo plano y el reconocimiento (y la corrección con la
            // tarjeta gráfica) se retrasa, hasta parecer que la tarjeta gráfica «no es lo bastante rápida».
            var options = new CoreWebView2EnvironmentOptions(
                "--disable-renderer-backgrounding --disable-background-timer-throttling "
                + "--disable-backgrounding-occluded-windows --disable-features=CalculateNativeWinOcclusion");
            env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Portable.DataDir, "WebView2"), options);
            await web.EnsureCoreWebView2Async(env);
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, "No se pudo iniciar el componente WebView2 de Windows, necesario para mostrar la aplicación.\n\n" + ex.Message,
                "Interpreter Pro", MessageBoxButton.OK, MessageBoxImage.Error);
            Close();
            return;
        }
        var core = web.CoreWebView2;
        core.Settings.AreDevToolsEnabled = true;
        core.Settings.IsStatusBarEnabled = false;
        core.DocumentTitleChanged += (_, _) => Title = string.IsNullOrWhiteSpace(core.DocumentTitle) ? "Interpreter Pro" : core.DocumentTitle;
        // El micrófono (también CABLE Output de VB-Cable) se concede solo a la página de Interpreter Pro.
        core.PermissionRequested += (_, e) =>
        {
            var ours = Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) && u.Host == home.Host;
            if (ours && e.PermissionKind == CoreWebView2PermissionKind.Microphone)
                e.State = CoreWebView2PermissionState.Allow;
        };
        // Los enlaces a otros sitios (guías, donaciones) se abren en el navegador de la persona.
        core.NewWindowRequested += async (_, e) =>
        {
            // La ventana flotante de los subtítulos: una ventana propia, siempre encima y transparente.
            if ((e.Name is "ip-subtitulos" or "ip-subtitulos-es") && e.Uri == "about:blank" && env != null)
            {
                var deferral = e.GetDeferral();
                var which = e.Name == "ip-subtitulos-es" ? "es" : "";
                FloatWindow? fw = null;
                try
                {
                    // Si aún queda la anterior, se cierra sin avisar a la página: el aviso acoplaría la que se está abriendo.
                    if (floats.Remove(which, out var old)) old.Close();
                    var f = e.WindowFeatures;
                    fw = new FloatWindow(f.HasSize ? f.Width : 640, f.HasSize ? f.Height : 220) { Owner = null };
                    if (which != "" && floats.TryGetValue("", out var first)) fw.PlaceNextTo(first);
                    fw.Show();
                    await fw.Init(env);
                    e.NewWindow = fw.Core;
                    e.Handled = true;
                    floats[which] = fw;
                    fw.Closed += (_, _) =>
                    {
                        if (!floats.TryGetValue(which, out var now) || now != fw) return;
                        floats.Remove(which);
                        Post(new { type = "float-closed", win = which });
                    };
                }
                catch
                {
                    // Se abre como ventana normal; la propia, si llegó a mostrarse vacía, se cierra.
                    if (fw != null && !floats.ContainsValue(fw)) { try { fw.Close(); } catch { /* */ } }
                }
                finally { deferral.Complete(); }
                return;
            }
            if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) && u.Host != home.Host && u.Scheme != "about")
            {
                e.Handled = true;
                // Solo páginas web: otro tipo de enlace (file:, ms-settings:…) abriría programas o archivos del equipo.
                if (u.Scheme is "http" or "https")
                {
                    try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch { /* sin navegador */ }
                }
            }
        };
        core.WebMessageReceived += (_, e) => OnMessage(e);
        core.Navigate(home.ToString());
        updater.Begin();
        WatchOutputs();
    }

    void OnMessage(CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!Uri.TryCreate(e.Source, UriKind.Absolute, out var src) || src.Host != home.Host) return;
        string type;
        string? device = null, lang = null, win = null;
        int mode = 0, ms = 1500;
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            type = doc.RootElement.GetProperty("type").GetString() ?? "";
            if (doc.RootElement.TryGetProperty("device", out var dv) && dv.ValueKind == JsonValueKind.String) device = dv.GetString();
            if (doc.RootElement.TryGetProperty("lang", out var lv) && lv.ValueKind == JsonValueKind.String) lang = lv.GetString();
            if (doc.RootElement.TryGetProperty("win", out var wv) && wv.ValueKind == JsonValueKind.String) win = wv.GetString();
            if (doc.RootElement.TryGetProperty("mode", out var md) && md.ValueKind == JsonValueKind.Number) mode = md.GetInt32();
            if (doc.RootElement.TryGetProperty("ms", out var mv) && mv.ValueKind == JsonValueKind.Number) ms = Math.Clamp(mv.GetInt32(), 0, 5000);
        }
        catch { return; }
        switch (type)
        {
            case "lc-hello":
                Post(new { type = "lc-hello", version = Version, liveCaptions = Lc.Exists, loopback = true, floating = true, outputs = true, audioInfo = true, oneLang = true, twoFloats = true });
                if (lc.State != "stopped") Post(new { type = "lc-status", state = lc.State, detail = lc.Detail });
                // La página se recargó (o se abrió otra vez): se le repite el aviso de versión nueva.
                if (updater.ReadyVersion != null) Post(new { type = "upd", state = "ready", version = updater.ReadyVersion, url = updater.ManualUrl });
                else if (updater.ManualVersion != null) Post(new { type = "upd", state = "manual", version = updater.ManualVersion, url = updater.ManualUrl });
                break;
            case "sys-start": Speakers(() => speakers.Start(device)); break;
            case "sys-list": PostOutputs(); break;
            case "sys-stop": Speakers(speakers.Stop); break;
            case "upd-apply": ApplyUpdate(); break;
            case "upd-check": _ = updater.CheckNow(); break;
            case "float-drag": if (floats.TryGetValue(win ?? "", out var dragged)) dragged.BeginDrag(); break;
            case "lc-start": lc.Start(mode, lang); break;
            case "lc-fix": lc.Fix(); break;
            case "lc-restart": lc.Restart(); break;
            case "lc-stop": lc.Stop(); break;
            // Ruta del audio (programa 0.8): dispositivos, predeterminados, volumen de cada uno y qué oye Live Captions.
            case "audio-info": Task.Run(() => Post(AudioRoute.Info(ms))); break;
            // Hacer de una salida la predeterminada de Windows (botón del aviso «Live Captions no oye la llamada»).
            case "audio-default":
                if (device != null) Task.Run(() =>
                {
                    var error = AudioRoute.SetDefaultOutput(device);
                    Post(new { type = "audio-default", ok = error == null, error });
                    Post(AudioRoute.Info(300));
                });
                break;
        }
    }

    void Speakers(Action action)
    {
        lock (speakerQueueGate)
            speakerQueue = speakerQueue.ContinueWith(_ => { try { action(); } catch { /* el estado lo avisa la captura */ } }, TaskScheduler.Default);
    }

    void ApplyUpdate()
    {
        if (updater.ReadyVersion == null) return;
        speakers.Stop();
        lc.Stop();
        if (!updater.Apply())
        {
            Post(new { type = "upd", state = "manual", version = updater.ReadyVersion, url = updater.ManualUrl });
            return;
        }
        restarting = true;
        try { Updater.Relaunch(args); } catch { /* se abrirá la versión nueva la próxima vez */ }
        Close();
    }

    // Audio de 16 bits en base64 (unos 0,9 KB por cada trozo de 20 ms).
    static string Pcm(short[] pcm) => Convert.ToBase64String(System.Runtime.InteropServices.MemoryMarshal.AsBytes(pcm.AsSpan()));

    // Los mensajes salen del hilo de Live Captions: WebView2 solo acepta llamadas desde el hilo de la ventana.
    void WatchOutputs()
    {
        try
        {
            devTimer = new System.Threading.Timer(_ => PostOutputs());
            followTimer = new System.Threading.Timer(_ => { if (speakers.FollowsDefault) speakers.Reconnect(); });
            devEnum = new NAudio.CoreAudioApi.MMDeviceEnumerator();
            devWatch = devEnum.CreateNotificationClient(false);
            // Los avisos llegan en un hilo de audio de Windows: solo se programa el envío (medio segundo después,
            // porque un cambio de auriculares produce varios avisos seguidos).
            void Changed() => devTimer?.Change(500, System.Threading.Timeout.Infinite);
            devWatch.DeviceAdded += (_, _) => Changed();
            devWatch.DeviceRemoved += (_, _) => Changed();
            devWatch.DeviceStateChanged += (_, _) => Changed();
            devWatch.DefaultDeviceChanged += (_, e) =>
            {
                Changed();
                // Se escucha «la salida predeterminada de Windows» y ha cambiado: se pasa a la nueva (un segundo
                // después, cuando Windows ya terminó de cambiarla).
                if (e.Flow == NAudio.CoreAudioApi.DataFlow.Render && e.Role == NAudio.CoreAudioApi.Role.Multimedia && speakers.FollowsDefault)
                    followTimer?.Change(1000, System.Threading.Timeout.Infinite);
            };
        }
        catch { /* sin avisos: la lista se actualiza al abrir Ajustes */ }
    }

    // Lista de salidas de audio para Ajustes → Sonido del equipo, con los nombres de Windows.
    void PostOutputs() => Task.Run(() => Post(new { type = "sys-devices", devices = SpeakerCapture.Outputs() }));

    void Post(object message)
    {
        var json = JsonSerializer.Serialize(message);
        Dispatcher.BeginInvoke(() =>
        {
            try { web.CoreWebView2?.PostWebMessageAsJson(json); } catch { /* ventana cerrándose */ }
        });
    }
}
