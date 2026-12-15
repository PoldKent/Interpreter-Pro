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
    FloatWindow? floatWin;
    bool restarting;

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
        updater.Status += (state, version, link) => Post(new { type = "upd", state, version, url = link });
        Loaded += async (_, _) => await Init();
        Closed += (_, _) =>
        {
            floatWin?.Close();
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
            env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Portable.DataDir, "WebView2"));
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
        // Los enlaces a otros sitios (guías, donaciones) se abren en el navegador de la persona. Solo direcciones web:
        // nunca se pasa a Windows un archivo local ni otro tipo de enlace.
        core.NewWindowRequested += async (_, e) =>
        {
            // La ventana flotante de los subtítulos: una ventana propia, siempre encima y transparente.
            if (e.Name == "ip-subtitulos" && e.Uri == "about:blank" && env != null)
            {
                var deferral = e.GetDeferral();
                try
                {
                    floatWin?.Close();
                    var f = e.WindowFeatures;
                    var fw = new FloatWindow(f.HasSize ? f.Width : 640, f.HasSize ? f.Height : 220) { Owner = null };
                    fw.Show();
                    await fw.Init(env);
                    e.NewWindow = fw.Core;
                    e.Handled = true;
                    floatWin = fw;
                    fw.Closed += (_, _) =>
                    {
                        if (floatWin == fw) floatWin = null;
                        Post(new { type = "float-closed" });
                    };
                }
                catch { /* se abre como ventana normal */ }
                finally { deferral.Complete(); }
                return;
            }
            if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var u)) { e.Handled = true; return; }
            // about:blank se queda en una ventana del propio programa, como antes; cualquier otro esquema que no sea web
            // (file:, ms-settings:, etc.) se ignora.
            if (u.Scheme == "about") return;
            if (u.Scheme != Uri.UriSchemeHttps && u.Scheme != Uri.UriSchemeHttp) { e.Handled = true; return; }
            if (u.Host != home.Host)
            {
                e.Handled = true;
                try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(e.Uri) { UseShellExecute = true }); } catch { /* sin navegador */ }
            }
        };
        core.WebMessageReceived += (_, e) => OnMessage(e);
        core.Navigate(home.ToString());
        updater.Begin();
    }

    void OnMessage(CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!Uri.TryCreate(e.Source, UriKind.Absolute, out var src) || src.Host != home.Host) return;
        string type;
        try { using var doc = JsonDocument.Parse(e.WebMessageAsJson); type = doc.RootElement.GetProperty("type").GetString() ?? ""; }
        catch { return; }
        switch (type)
        {
            case "lc-hello":
                Post(new { type = "lc-hello", version = Version, liveCaptions = Lc.Exists, loopback = true, floating = true });
                if (lc.State != "stopped") Post(new { type = "lc-status", state = lc.State, detail = lc.Detail });
                // La página se recargó (o se abrió otra vez): se le repite el aviso de versión nueva.
                if (updater.ReadyVersion != null) Post(new { type = "upd", state = "ready", version = updater.ReadyVersion, url = updater.ManualUrl });
                else if (updater.ManualVersion != null) Post(new { type = "upd", state = "manual", version = updater.ManualVersion, url = updater.ManualUrl });
                break;
            case "sys-start": Task.Run(speakers.Start); break;
            case "sys-stop": Task.Run(speakers.Stop); break;
            case "upd-apply": ApplyUpdate(); break;
            case "float-drag": floatWin?.BeginDrag(); break;
            case "lc-start": lc.Start(); break;
            case "lc-stop": lc.Stop(); break;
        }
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
    void Post(object message)
    {
        var json = JsonSerializer.Serialize(message);
        Dispatcher.BeginInvoke(() =>
        {
            try { web.CoreWebView2?.PostWebMessageAsJson(json); } catch { /* ventana cerrándose */ }
        });
    }
}
