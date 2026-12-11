using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Automation;
using Microsoft.Win32;

namespace PruebaLiveCaptions;

// Una ventana de Live Captions y su texto. La lectura del texto sigue el método de LiveCaptions-Translator
// (SakiRinn, Apache-2.0): el nombre del elemento con AutomationId "CaptionsTextBlock".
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

    public string Text()
    {
        try
        {
            text ??= El.FindFirst(TreeScope.Descendants,
                new PropertyCondition(AutomationElement.AutomationIdProperty, "CaptionsTextBlock"));
            return text?.Current.Name ?? "";
        }
        catch (ElementNotAvailableException) { text = null; return ""; }
        catch (Exception) { text = null; return ""; }
    }

    public bool HasTextBlock() { Text(); return text != null; }

    static readonly Condition Blocks = new OrCondition(
        new PropertyCondition(AutomationElement.AutomationIdProperty, "CaptionsTextBlock"),
        new PropertyCondition(AutomationElement.AutomationIdProperty, "ReadyToCaptionTextBlock"));

    // Lectura nueva en cada llamada (sin caché): el texto de los subtítulos y el aviso «Listo para mostrar
    // subtítulos en directo en …», que Live Captions muestra en lugar del texto mientras no oye a nadie
    // y justo después de cambiar de idioma. Cada uno es null si no está en la ventana.
    public (string? Caption, string? Ready) State()
    {
        string? caption = null, ready = null;
        try
        {
            foreach (AutomationElement e in El.FindAll(TreeScope.Descendants, Blocks))
            {
                try
                {
                    var c = e.Current;
                    if (c.AutomationId == "CaptionsTextBlock") caption = c.Name ?? "";
                    else ready = c.Name ?? "";
                }
                catch { /* elemento caducado */ }
            }
        }
        catch { /* ventana cerrada */ }
        return (caption, ready);
    }
}

internal static class Lc
{
    public const string WindowClass = "LiveCaptionsDesktopWindow";
    public static string ExePath => Path.Combine(Environment.SystemDirectory, "LiveCaptions.exe");

    public static Process[] Processes() => Process.GetProcessesByName("LiveCaptions");

    public static void KillAll()
    {
        foreach (var p in Processes())
        {
            try { p.Kill(); p.WaitForExit(5000); } catch { /* ya cerrado */ }
        }
    }

    // Ajustes de Live Captions en el registro del usuario (hallados en la prueba 0.1).
    const string UiKey = @"Software\Microsoft\LiveCaptions\UI";
    const string MainKey = @"Software\Microsoft\LiveCaptions";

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

    public static int? ReadRunningState()
    {
        try { using var k = Registry.CurrentUser.OpenSubKey(MainKey); return k?.GetValue("RunningState") as int?; }
        catch { return null; }
    }

    public static void WriteRunningState(int? value)
    {
        try
        {
            using var k = Registry.CurrentUser.CreateSubKey(MainKey, true);
            if (value == null) k.DeleteValue("RunningState", false);
            else k.SetValue("RunningState", value.Value, RegistryValueKind.DWord);
        }
        catch { /* sin acceso */ }
    }

    // Copia temporal de LiveCaptions.exe (y de sus textos traducidos) para probar si una copia
    // se abre como segunda instancia. Devuelve la ruta del ejecutable copiado o null.
    public static string? CopyExe(string dir)
    {
        try
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            Directory.CreateDirectory(dir);
            var target = Path.Combine(dir, "LiveCaptions.exe");
            File.Copy(ExePath, target);
            foreach (var sub in Directory.EnumerateDirectories(Environment.SystemDirectory))
            {
                var mui = Path.Combine(sub, "LiveCaptions.exe.mui");
                if (!File.Exists(mui)) continue;
                var to = Path.Combine(dir, Path.GetFileName(sub));
                Directory.CreateDirectory(to);
                File.Copy(mui, Path.Combine(to, "LiveCaptions.exe.mui"));
            }
            return target;
        }
        catch { return null; }
    }

    public static Process? StartFrom(string exe)
    {
        try { return Process.Start(new ProcessStartInfo(exe) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(exe)! }); }
        catch { return null; }
    }

    public static void KillExcept(int keep)
    {
        foreach (var p in Processes())
        {
            if (p.Id == keep) continue;
            try { p.Kill(); p.WaitForExit(5000); } catch { /* ya cerrado */ }
        }
    }

    public static void Kill(int pid)
    {
        try { var p = Process.GetProcessById(pid); p.Kill(); p.WaitForExit(5000); } catch { /* ya cerrado */ }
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

    // Ventanas de primer nivel de un proceso (los menús y diálogos de Live Captions pueden ser ventanas aparte).
    public static List<AutomationElement> TopLevel(int pid)
    {
        var list = new List<AutomationElement>();
        try
        {
            foreach (AutomationElement e in AutomationElement.RootElement.FindAll(TreeScope.Children,
                         new PropertyCondition(AutomationElement.ProcessIdProperty, pid)))
                list.Add(e);
        }
        catch { /* árbol no disponible */ }
        return list;
    }

    // Elementos de una ventana de Live Captions y de las ventanas emergentes de su proceso (menús, diálogos),
    // sin entrar en otra ventana de subtítulos del mismo proceso.
    public static IEnumerable<AutomationElement> AllElements(LcWindow w)
    {
        var roots = new List<AutomationElement> { w.El };
        foreach (var top in TopLevel(w.Pid))
        {
            try { if (top.Current.ClassName != WindowClass) roots.Add(top); } catch { /* cerrada */ }
        }
        foreach (var root in roots)
        {
            AutomationElementCollection? all = null;
            try { all = root.FindAll(TreeScope.Subtree, Condition.TrueCondition); } catch { /* cerrada */ }
            if (all == null) continue;
            foreach (AutomationElement e in all) yield return e;
        }
    }

    public static AutomationElement? WaitFind(LcWindow w, Func<AutomationElement, bool> pred, int timeoutMs)
    {
        var sw = Stopwatch.StartNew();
        do
        {
            foreach (var e in AllElements(w))
            {
                try { if (pred(e)) return e; } catch { /* elemento caducado */ }
            }
            if (sw.ElapsedMilliseconds >= timeoutMs) break;
            Thread.Sleep(150);
        } while (sw.ElapsedMilliseconds < timeoutMs);
        return null;
    }

    public static string Describe(AutomationElement e)
    {
        try
        {
            var c = e.Current;
            var pats = string.Join(",", e.GetSupportedPatterns().Select(p => p.ProgrammaticName.Replace("PatternIdentifiers.Pattern", "")));
            var name = c.Name ?? "";
            if (name.Length > 90) name = name[..90] + "…";
            return $"{c.ControlType.ProgrammaticName.Replace("ControlType.", "")} name=\"{name}\" id=\"{c.AutomationId}\" class=\"{c.ClassName}\" [{pats}]";
        }
        catch (Exception ex) { return "(no disponible: " + ex.GetType().Name + ")"; }
    }

    // Árbol de controles de todas las ventanas del proceso, para el informe.
    public static string Dump(int pid, int maxNodes = 600)
    {
        var sb = new StringBuilder();
        int count = 0;
        var walker = TreeWalker.ControlViewWalker;
        void Walk(AutomationElement e, int depth)
        {
            if (count++ > maxNodes || depth > 30) return;
            sb.Append(new string(' ', depth * 2)).AppendLine(Describe(e));
            AutomationElement? child = null;
            try { child = walker.GetFirstChild(e); } catch { /* caducado */ }
            while (child != null)
            {
                Walk(child, depth + 1);
                try { child = walker.GetNextSibling(child); } catch { child = null; }
            }
        }
        foreach (var top in TopLevel(pid)) Walk(top, 0);
        return sb.ToString();
    }

    public static bool Activate(AutomationElement e)
    {
        try
        {
            if (e.TryGetCurrentPattern(InvokePattern.Pattern, out var p)) { ((InvokePattern)p).Invoke(); return true; }
            if (e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out p)) { ((SelectionItemPattern)p).Select(); return true; }
            if (e.TryGetCurrentPattern(TogglePattern.Pattern, out p)) { ((TogglePattern)p).Toggle(); return true; }
            if (e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out p)) { ((ExpandCollapsePattern)p).Expand(); return true; }
        }
        catch { /* el control no aceptó la acción */ }
        return false;
    }

    static readonly Regex LanguageMenu = new(@"(?i)(cambiar idioma|change language|idioma|language)", RegexOptions.Compiled);
    static readonly Regex Confirm = new(@"(?i)^(continuar|continue|aceptar|ok|listo|done|guardar|save|aplicar|apply)$", RegexOptions.Compiled);

    static Regex Target(string lang) => lang == "en"
        ? new(@"(?i)^(ingl[eé]s|english)")
        : new(@"(?i)^(espa[nñ]ol|spanish)");

    static readonly ControlType[] Clickable =
    {
        ControlType.MenuItem, ControlType.Button, ControlType.ListItem, ControlType.Hyperlink,
        ControlType.SplitButton, ControlType.RadioButton, ControlType.TreeItem, ControlType.DataItem
    };

    static readonly AutomationPattern[] Actions =
    {
        InvokePattern.Pattern, SelectionItemPattern.Pattern, TogglePattern.Pattern, ExpandCollapsePattern.Pattern
    };

    // Un control que se puede pulsar o elegir (no una etiqueta de texto).
    static bool Actionable(AutomationElement e) =>
        Clickable.Contains(e.Current.ControlType) && e.GetSupportedPatterns().Any(p => Actions.Contains(p));

    // Cambia el idioma de una ventana de Live Captions recorriendo su menú: Ajustes › Cambiar idioma › idioma › Continuar.
    // Devuelve el tiempo de la automatización o -1 si algún paso falla; cada paso queda en el informe.
    public static long SwitchLanguage(LcWindow w, string lang, Report r, bool dump)
    {
        var sw = Stopwatch.StartNew();
        var settings = WaitFind(w, e => e.Current.AutomationId == "SettingsButton", 3000);
        if (settings == null) { r.Line("   No se encontró el botón de ajustes (SettingsButton)."); if (dump) r.Detail(Dump(w.Pid)); return -1; }
        if (!Activate(settings)) { r.Line("   El botón de ajustes no respondió."); return -1; }
        r.Detail($"   Ajustes abiertos ({sw.ElapsedMilliseconds} ms).");

        var menu = WaitFind(w, e => Actionable(e) && LanguageMenu.IsMatch(e.Current.Name ?? "")
                                          && !Target("en").IsMatch(e.Current.Name ?? "") && !Target("es").IsMatch(e.Current.Name ?? ""), 4000);
        if (dump) { r.Detail("--- Árbol tras abrir Ajustes ---"); r.Detail(Dump(w.Pid)); }
        if (menu == null) { r.Line("   No apareció la opción «Cambiar idioma»."); Escape(w); return -1; }
        r.Detail($"   Opción encontrada: {Describe(menu)}");
        if (!Activate(menu)) { r.Line("   La opción «Cambiar idioma» no respondió."); Escape(w); return -1; }

        var target = Target(lang);
        bool IsItem(AutomationElement e) => target.IsMatch(e.Current.Name ?? "") && Actionable(e);
        // La lista puede aparecer directamente o dentro de un desplegable: se espera cualquiera de los dos.
        var first = WaitFind(w, e => IsItem(e) || e.Current.ControlType == ControlType.ComboBox, 4000);
        var item = first;
        if (first != null && first.Current.ControlType == ControlType.ComboBox)
        {
            if (dump) { r.Detail("--- Árbol del cuadro de idioma ---"); r.Detail(Dump(w.Pid)); }
            item = null;
            if (first.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out var ec))
            {
                try { ((ExpandCollapsePattern)ec).Expand(); } catch { /* sin desplegable */ }
                item = WaitFind(w, IsItem, 3000);
            }
        }
        if (dump) { r.Detail("--- Árbol con la lista de idiomas ---"); r.Detail(Dump(w.Pid)); }
        if (item == null) { r.Line($"   No se encontró «{Lang.Name(lang)}» en la lista de idiomas."); Escape(w); return -1; }

        // Preferir la variante de Estados Unidos / México si hay varias.
        var preferred = WaitFind(w, e => IsItem(e) && Regex.IsMatch(e.Current.Name ?? "", lang == "en" ? "(?i)(estados unidos|united states)" : "(?i)(m[eé]xico)"), 0);
        if (preferred != null) item = preferred;
        r.Detail($"   Idioma elegido: {Describe(item)}");
        try { if (item.TryGetCurrentPattern(ScrollItemPattern.Pattern, out var si)) ((ScrollItemPattern)si).ScrollIntoView(); } catch { /* sin desplazamiento */ }
        if (!Activate(item)) { r.Line("   El idioma no se pudo seleccionar."); Escape(w); return -1; }

        var ok = WaitFind(w, e => e.Current.ControlType == ControlType.Button && Confirm.IsMatch((e.Current.Name ?? "").Trim()), 1500);
        if (ok != null)
        {
            r.Detail($"   Confirmación: {Describe(ok)}");
            Activate(ok);
        }
        else r.Detail("   No apareció botón de confirmación (puede no hacer falta).");
        if (dump) { r.Detail("--- Árbol tras confirmar ---"); r.Detail(Dump(w.Pid)); }
        return sw.ElapsedMilliseconds;
    }

    // No se envían teclas: podrían llegar a otra aplicación. Si un menú queda abierto, el informe lo indica.
    static void Escape(LcWindow w) { }
}
