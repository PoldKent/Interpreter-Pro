namespace InterpreterPro;

// Programa portable: se descomprime y se abre, sin instalar nada. El historial, los ajustes y los modelos
// descargados (el perfil de WebView2) se guardan en la carpeta «datos», junto a InterpreterPro.exe, para poder
// llevar el programa a otro equipo o en una memoria USB con todo lo suyo. Si esa carpeta no se puede escribir
// (por ejemplo, dentro de Archivos de programa), se usa %LOCALAPPDATA%\InterpreterPro, como en la versión 0.1.
internal static class Portable
{
    public static string AppDir { get; } = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
    public static string LegacyDataDir { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "InterpreterPro");

    static string? dataDir;
    public static string DataDir => dataDir ??= ResolveData();

    // Carpetas propias del programa que la actualización no debe tocar.
    public static readonly string[] Reserved = { "datos", "actualizacion", "version-anterior" };

    public static bool CanWrite(string dir)
    {
        try
        {
            Directory.CreateDirectory(dir);
            var probe = Path.Combine(dir, $".prueba-{Environment.ProcessId}");
            File.WriteAllText(probe, "");
            File.Delete(probe);
            return true;
        }
        catch { return false; }
    }

    static string ResolveData()
    {
        var local = Path.Combine(AppDir, "datos");
        if (!CanWrite(local)) return LegacyDataDir;
        MigrateLegacy(local);
        return local;
    }

    // La primera vez, el perfil de la versión 0.1/0.2 (%LOCALAPPDATA%) pasa a «datos»: se conservan el historial,
    // los ajustes y los modelos ya descargados.
    static void MigrateLegacy(string local)
    {
        var from = Path.Combine(LegacyDataDir, "WebView2");
        var to = Path.Combine(local, "WebView2");
        if (!Directory.Exists(from) || Directory.Exists(to)) return;
        try { Directory.Move(from, to); return; }
        catch { /* otra unidad, o en uso: se copia */ }
        try { CopyDir(from, to); }
        catch
        {
            try { Directory.Delete(to, true); } catch { /* */ }
        }
    }

    static void CopyDir(string from, string to)
    {
        Directory.CreateDirectory(to);
        foreach (var f in Directory.GetFiles(from)) File.Copy(f, Path.Combine(to, Path.GetFileName(f)), true);
        foreach (var d in Directory.GetDirectories(from)) CopyDir(d, Path.Combine(to, Path.GetFileName(d)));
    }
}
