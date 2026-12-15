using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows.Automation;
using Microsoft.Win32;

namespace InterpreterPro;

// Abrir, ocultar y leer Live Captions. Sigue el método de LiveCaptions-Translator (SakiRinn y colaboradores,
// Apache-2.0): ventana de clase LiveCaptionsDesktopWindow, texto en el elemento con AutomationId «CaptionsTextBlock».
// La segunda instancia se abre cerrando los objetos de instancia única de la primera (comprobado en la sonda 0.3 del
// programa de prueba, windows/PruebaLiveCaptions).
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

    public static void KillAll()
    {
        foreach (var p in Process.GetProcessesByName("LiveCaptions"))
        {
            try { p.Kill(); p.WaitForExit(5000); } catch { /* ya cerrado */ }
        }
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

    // Oculta por este programa (fuera de la barra de tareas).
    public static bool IsHidden(IntPtr hWnd) => (GetWindowLong(hWnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0;

    // Minimizada y fuera de la barra de tareas.
    public static void Hide(IntPtr hWnd)
    {
        var ex = GetWindowLong(hWnd, GWL_EXSTYLE);
        ShowWindow(hWnd, SW_MINIMIZE);
        SetWindowLong(hWnd, GWL_EXSTYLE, ex | WS_EX_TOOLWINDOW);
    }
}
