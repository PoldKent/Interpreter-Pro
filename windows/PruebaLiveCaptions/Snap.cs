using Microsoft.Win32;

namespace PruebaLiveCaptions;

// Fotografía de los ajustes del usuario donde Live Captions podría guardar el idioma (registro y archivos),
// para descubrir qué cambia al cambiar de idioma.
internal sealed class Snap
{
    public sealed record Value(string Root, string SubKey, string Name, RegistryValueKind Kind, object? Data, string Text);

    static readonly string[] RegRoots =
    {
        @"Software\Microsoft\LiveCaptions",
        @"Software\Microsoft\Speech_OneCore",
        @"Software\Microsoft\Speech",
        @"Software\Microsoft\Accessibility",
    };

    public readonly Dictionary<string, Value> Reg = new();
    public readonly Dictionary<string, string> Files = new();

    public static Snap Take()
    {
        var s = new Snap();
        foreach (var root in RegRoots)
        {
            try
            {
                using var k = Registry.CurrentUser.OpenSubKey(root);
                if (k != null) s.Walk(k, root, root, 0);
            }
            catch { /* sin acceso */ }
        }
        foreach (var dir in FileRoots())
        {
            try
            {
                foreach (var f in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories).Take(3000))
                {
                    try { var i = new FileInfo(f); s.Files[f] = $"{i.Length} bytes, {i.LastWriteTime:HH:mm:ss.fff}"; } catch { /* bloqueado */ }
                }
            }
            catch { /* sin acceso */ }
        }
        return s;
    }

    static IEnumerable<string> FileRoots()
    {
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        foreach (var baseDir in new[] { Path.Combine(local, "Microsoft"), Path.Combine(roaming, "Microsoft"), Path.Combine(local, "Packages") })
        {
            if (!Directory.Exists(baseDir)) continue;
            IEnumerable<string> dirs;
            try { dirs = Directory.EnumerateDirectories(baseDir).ToList(); } catch { continue; }
            foreach (var d in dirs)
            {
                var n = Path.GetFileName(d);
                if (n.Contains("Caption", StringComparison.OrdinalIgnoreCase) || n.Contains("Speech", StringComparison.OrdinalIgnoreCase))
                    yield return d;
            }
        }
    }

    void Walk(RegistryKey k, string root, string path, int depth)
    {
        if (Reg.Count > 20000) return;
        foreach (var name in k.GetValueNames())
        {
            try
            {
                var kind = k.GetValueKind(name);
                var data = k.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames);
                var sub = path;
                Reg[$@"HKCU\{path}|{name}"] = new Value(root, sub, name, kind, data, Format(kind, data));
            }
            catch { /* sin acceso */ }
        }
        if (depth > 8) return;
        foreach (var child in k.GetSubKeyNames())
        {
            try
            {
                using var c = k.OpenSubKey(child);
                if (c != null) Walk(c, root, path + "\\" + child, depth + 1);
            }
            catch { /* sin acceso */ }
        }
    }

    static string Format(RegistryValueKind kind, object? data) => data switch
    {
        null => $"{kind}:(vacío)",
        byte[] b => $"{kind}:{Convert.ToHexString(b.Length > 128 ? b[..128] : b)}{(b.Length > 128 ? $"…({b.Length} bytes)" : "")}",
        string[] a => $"{kind}:{string.Join(" | ", a)}",
        _ => $"{kind}:{data}",
    };

    public static List<string> Diff(Snap a, Snap b)
    {
        var lines = new List<string>();
        foreach (var key in a.Reg.Keys.Union(b.Reg.Keys).OrderBy(x => x))
        {
            a.Reg.TryGetValue(key, out var x); b.Reg.TryGetValue(key, out var y);
            if (x?.Text != y?.Text) lines.Add($"  {key}: {x?.Text ?? "(no existía)"} -> {y?.Text ?? "(borrado)"}");
        }
        foreach (var key in a.Files.Keys.Union(b.Files.Keys).OrderBy(x => x))
        {
            a.Files.TryGetValue(key, out var x); b.Files.TryGetValue(key, out var y);
            if (x != y) lines.Add($"  ARCHIVO {key}: {x ?? "(no existía)"} -> {y ?? "(borrado)"}");
        }
        return lines;
    }

    // Valores del registro que valen lo mismo en las dos fotos del idioma A y distinto en la del idioma B:
    // son los candidatos a guardar el idioma.
    public static List<(Value A, Value B)> LanguageKeys(Snap a1, Snap b, Snap a2)
    {
        var list = new List<(Value, Value)>();
        foreach (var (key, va) in a1.Reg)
        {
            if (!a2.Reg.TryGetValue(key, out var va2) || va2.Text != va.Text) continue;
            if (!b.Reg.TryGetValue(key, out var vb) || vb.Text == va.Text) continue;
            list.Add((va, vb));
        }
        return list;
    }

    public static void Apply(IEnumerable<Value> values)
    {
        foreach (var v in values)
        {
            using var k = Registry.CurrentUser.CreateSubKey(v.SubKey, true);
            if (v.Data != null) k.SetValue(v.Name, v.Data, v.Kind);
        }
    }
}
