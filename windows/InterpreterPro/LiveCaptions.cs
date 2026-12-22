using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows.Automation;
using Microsoft.Win32;

namespace InterpreterPro;

// Abrir, ocultar y leer Live Captions. Sigue el método de LiveCaptions-Translator (SakiRinn y colaboradores,
// Apache-2.0): ventana de clase LiveCaptionsDesktopWindow, texto en el elemento con AutomationId «CaptionsTextBlock».
// La segunda instancia se abre cerrando los objetos de instancia única de la primera (comprobado en la sonda 0.3 del
// programa de prueba PruebaLiveCaptions, ya retirado; véase el historial de git).
internal sealed class LcWindow
{
    public required AutomationElement El;
    public int Pid;
    public IntPtr Hwnd;
    AutomationElement? text;

    public bool Alive
    {
        get { try { _ = El.Current.Name; return true; } catch { return false; } }
    }

    // Texto de los subtítulos, o null si la ventana aún no lo muestra (aviso «Listo para mostrar subtítulos…»).
    public string? Caption()
    {
        try
        {
            text ??= El.FindFirst(TreeScope.Descendants,
                new PropertyCondition(AutomationElement.AutomationIdProperty, "CaptionsTextBlock"));
            return text?.Current.Name;
        }
        catch { text = null; return null; }
    }

    static readonly Condition Blocks = new OrCondition(
        new PropertyCondition(AutomationElement.AutomationIdProperty, "CaptionsTextBlock"),
        new PropertyCondition(AutomationElement.AutomationIdProperty, "ReadyToCaptionTextBlock"));

    // Lista para subtitular: muestra el aviso «Listo para mostrar…» o ya tiene texto.
    public bool Ready()
    {
        try { return El.FindFirst(TreeScope.Descendants, Blocks) != null; }
        catch { return false; }
    }
}

internal static class Lc
{
    public const string WindowClass = "LiveCaptionsDesktopWindow";
    public static string ExePath => Path.Combine(Environment.SystemDirectory, "LiveCaptions.exe");
    public static bool Exists => File.Exists(ExePath);

    const string UiKey = @"Software\Microsoft\LiveCaptions\UI";

    public static string? ReadLanguage()
    {
        try { using var k = Registry.CurrentUser.OpenSubKey(UiKey); return k?.GetValue("CaptionLanguage") as string; }
        catch { return null; }
    }

    public static void WriteLanguage(string code)
    {
        using var k = Registry.CurrentUser.CreateSubKey(UiKey, true);
        k.SetValue("CaptionLanguage", code, RegistryValueKind.String);
    }

    // Qué oye Live Captions (Windows 11 25H2/26H2, compilación 26200.10075 / 26300.10075 o posterior): valor DWORD
    // AudioCaptureMode, 0 nada · 1 sonido del equipo · 2 micrófono · 3 los dos. Se lee al abrirse Live Captions.
    // En compilaciones anteriores el ajuste es la casilla «Incluir audio del micrófono» (ver EnsureMic).
    public static int? ReadCaptureMode()
    {
        try { using var k = Registry.CurrentUser.OpenSubKey(UiKey); return k?.GetValue("AudioCaptureMode") is int v ? v : null; }
        catch { return null; }
    }

    // null: se borra el valor (Live Captions vuelve a su comportamiento predeterminado).
    public static void WriteCaptureMode(int? mode)
    {
        using var k = Registry.CurrentUser.CreateSubKey(UiKey, true);
        if (mode is int m) k.SetValue("AudioCaptureMode", m, RegistryValueKind.DWord);
        else k.DeleteValue("AudioCaptureMode", false);
    }

    public enum MicResult { Activated, AlreadyOn, NotFound }

    // Compilaciones anteriores de Live Captions: activa la casilla «Incluir audio del micrófono» (Configuración ›
    // Preferencias) por automatización de la interfaz, como haría la persona. Live Captions la guarda en sus propios
    // ajustes. El menú queda abierto en la ventana oculta: después hay que cerrar y volver a abrir Live Captions.
    public static MicResult EnsureMic(LcWindow w, out string detail)
    {
        detail = "";
        try
        {
            var btn = w.El.FindFirst(TreeScope.Descendants,
                new PropertyCondition(AutomationElement.AutomationIdProperty, "SettingsButton"));
            if (btn == null) { detail = "sin botón de configuración"; return MicResult.NotFound; }
            Press(btn, false);
            var prefs = WaitFor(w, e => NameHas(e, "preferenc"), 2500);
            if (prefs != null) Press(prefs, true);
            var mic = WaitFor(w, e => NameHas(e, "micr") && !NameHas(e, "solo") && !NameHas(e, "only")
                                      && e.TryGetCurrentPattern(TogglePattern.Pattern, out _), 2500);
            if (mic == null) { detail = "no tiene la casilla «Incluir audio del micrófono»"; return MicResult.NotFound; }
            var toggle = (TogglePattern)mic.GetCurrentPattern(TogglePattern.Pattern);
            if (toggle.Current.ToggleState == ToggleState.On) return MicResult.AlreadyOn;
            toggle.Toggle();
            Thread.Sleep(400);
            return MicResult.Activated;
        }
        catch (Exception ex) { detail = ex.Message; return MicResult.NotFound; }
    }

    static bool NameHas(AutomationElement e, string part)
    {
        try { return e.Current.Name.Contains(part, StringComparison.OrdinalIgnoreCase); } catch { return false; }
    }

    static void Press(AutomationElement e, bool expand)
    {
        if (expand && e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out var ec)) { ((ExpandCollapsePattern)ec).Expand(); return; }
        if (e.TryGetCurrentPattern(InvokePattern.Pattern, out var inv)) { ((InvokePattern)inv).Invoke(); return; }
        if (e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out ec)) ((ExpandCollapsePattern)ec).Expand();
    }

    // Los menús de Live Captions pueden abrirse dentro de su ventana o como ventanas emergentes de su proceso.
    static AutomationElement? WaitFor(LcWindow w, Func<AutomationElement, bool> pred, int timeoutMs)
    {
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < timeoutMs)
        {
            var roots = new List<AutomationElement> { w.El };
            try
            {
                foreach (AutomationElement r in AutomationElement.RootElement.FindAll(TreeScope.Children,
                             new PropertyCondition(AutomationElement.ProcessIdProperty, w.Pid)))
                    if (!roots.Contains(r)) roots.Add(r);
            }
            catch { /* árbol no disponible */ }
            foreach (var r in roots)
            {
                try
                {
                    foreach (AutomationElement e in r.FindAll(TreeScope.Descendants, Condition.TrueCondition))
                        if (pred(e)) return e;
                }
                catch { /* el menú cambió mientras se recorría */ }
            }
            Thread.Sleep(150);
        }
        return null;
    }

    // Cierra todas las Live Captions, salvo las de `keep` (las de la persona que deben seguir abiertas).
    public static void KillAll(ICollection<int>? keep = null)
    {
        foreach (var p in Process.GetProcessesByName("LiveCaptions"))
        {
            if (keep != null && keep.Contains(p.Id)) continue;
            try { p.Kill(); p.WaitForExit(5000); } catch { /* ya cerrado */ }
        }
    }

    public static bool Running(int pid)
    {
        try { using var p = Process.GetProcessById(pid); return !p.HasExited; } catch { return false; }
    }

    public static Process? Start()
    {
        try { return Process.Start(new ProcessStartInfo(ExePath) { UseShellExecute = false }); }
        catch { return null; }
    }

    public static List<LcWindow> Windows()
    {
        var list = new List<LcWindow>();
        try
        {
            var found = AutomationElement.RootElement.FindAll(TreeScope.Children,
                new PropertyCondition(AutomationElement.ClassNameProperty, WindowClass));
            foreach (AutomationElement e in found)
            {
                try { list.Add(new LcWindow { El = e, Pid = e.Current.ProcessId, Hwnd = new IntPtr(e.Current.NativeWindowHandle) }); }
                catch { /* desapareció */ }
            }
        }
        catch { /* árbol no disponible */ }
        return list;
    }

    public static LcWindow? WaitWindow(Func<LcWindow, bool> pred, int timeoutMs)
    {
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < timeoutMs)
        {
            var w = Windows().FirstOrDefault(pred);
            if (w != null) return w;
            Thread.Sleep(100);
        }
        return null;
    }

    public static void WaitReady(LcWindow w, int timeoutMs = 20000)
    {
        var sw = Stopwatch.StartNew();
        while (sw.ElapsedMilliseconds < timeoutMs && !w.Ready()) Thread.Sleep(100);
    }

    // ---------------------------------------------------------------- ventana oculta (como LiveCaptions-Translator)

    const int GWL_EXSTYLE = -20, WS_EX_TOOLWINDOW = 0x80, SW_MINIMIZE = 6;
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int cmd);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hWnd, int index);
    [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hWnd, int index, int value);

    // Oculta por este programa (fuera de la barra de tareas): las demás son de la persona.
    public static bool IsHidden(IntPtr hWnd) => (GetWindowLong(hWnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0;

    // Minimizada y fuera de la barra de tareas.
    public static void Hide(IntPtr hWnd)
    {
        var ex = GetWindowLong(hWnd, GWL_EXSTYLE);
        ShowWindow(hWnd, SW_MINIMIZE);
        SetWindowLong(hWnd, GWL_EXSTYLE, ex | WS_EX_TOOLWINDOW);
    }
}
