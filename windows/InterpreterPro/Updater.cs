using System.Diagnostics;
using System.IO.Compression;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;

namespace InterpreterPro;

// Actualización automática del programa portable. La parte web ya se actualiza sola (el programa carga la página
// publicada); esto cambia los archivos del propio programa.
//
// 1. Al abrirse y cada 6 horas lee InterpreterPro-Windows.json del último release de GitHub (lo crea el flujo
//    .github/workflows/release.yml): versión, dirección del ZIP y su huella SHA-256.
// 2. Si hay una versión más nueva, descarga el ZIP en «actualizacion», comprueba la huella y lo descomprime.
// 3. La página lo anuncia; se aplica cuando la persona pulsa «Reiniciar y actualizar» (nunca en medio de una
//    sesión) o, si no, al cerrar el programa.
// 4. Para aplicarla, cada archivo en uso se renombra a «.anterior» (Windows lo permite aunque esté abierto) y el nuevo
//    ocupa su lugar. Al abrirse la versión nueva, los «.anterior» pasan a la carpeta «version-anterior».
// La carpeta «datos» no se toca nunca.
internal sealed class Updater : IDisposable
{
    const string ManifestUrl = "https://github.com/PoldKent/Interpreter-Pro/releases/latest/download/InterpreterPro-Windows.json";
    const string ReleasesPage = "https://github.com/PoldKent/Interpreter-Pro/releases/latest";
    const string Suffix = ".anterior";
    static readonly TimeSpan Every = TimeSpan.FromHours(6);

    // (estado, versión, dirección para descargarla a mano, detalle)
    // ready | manual: hay una versión nueva. Solo con «Buscar actualizaciones» (CheckNow), además:
    // checking · downloading · none (ya es la última) · error.
    public event Action<string, string, string, string>? Status;

    readonly Version current;
    readonly HttpClient http;
    readonly CancellationTokenSource stop = new();
    readonly SemaphoreSlim busy = new(1, 1);
    string? stagedDir;
    public string? ReadyVersion { get; private set; }
    public string? ManualVersion { get; private set; }
    public string ManualUrl { get; private set; } = ReleasesPage;

    static string WorkDir => Path.Combine(Portable.AppDir, "actualizacion");

    public Updater(Version current)
    {
        this.current = current;
        http = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
        http.DefaultRequestHeaders.UserAgent.ParseAdd($"InterpreterPro/{current.ToString(3)}");
    }

    public void Begin()
    {
        _ = Task.Run(async () =>
        {
            try { await Task.Delay(TimeSpan.FromSeconds(15), stop.Token); } catch { return; }
            while (!stop.IsCancellationRequested)
            {
                await Check();
                try { await Task.Delay(Every, stop.Token); } catch { return; }
            }
        });
    }

    // «Buscar actualizaciones» en la página: comprueba ya e informa de cada paso. Si había una comprobación en curso,
    // espera a que termine y responde con su resultado.
    public async Task CheckNow()
    {
        Status?.Invoke("checking", current.ToString(3), ManualUrl, "");
        await Check(manual: true);
    }

    async Task Check(bool manual = false)
    {
        if (manual) { try { await busy.WaitAsync(stop.Token); } catch { return; } }
        else if (!await busy.WaitAsync(0)) return;
        void Report(string state, string version, string detail = "") { if (manual) Status?.Invoke(state, version, ManualUrl, detail); }
        try
        {
            using var doc = JsonDocument.Parse(await http.GetStringAsync(ManifestUrl, stop.Token));
            var root = doc.RootElement;
            var version = Version.Parse(root.GetProperty("version").GetString() ?? "0.0.0");
            var url = root.GetProperty("url").GetString() ?? "";
            var sha = (root.GetProperty("sha256").GetString() ?? "").ToLowerInvariant();
            if (root.TryGetProperty("page", out var p) && p.GetString() is { Length: > 0 } page) ManualUrl = page;
            if (version <= current) { Report("none", current.ToString(3)); return; }
            var v = version.ToString(3);
            if (ReadyVersion == v) { Report("ready", v); return; }
            if (!url.StartsWith("https://github.com/PoldKent/Interpreter-Pro/", StringComparison.OrdinalIgnoreCase))
            {
                Report("error", v, "dirección de descarga no válida");
                return;
            }

            if (!Portable.CanWrite(WorkDir) || !Portable.CanWrite(Portable.AppDir))
            {
                ManualVersion = v;
                Status?.Invoke("manual", v, ManualUrl, "");
                return;
            }
            Report("downloading", v);

            var zip = Path.Combine(WorkDir, $"InterpreterPro-Windows-{v}.zip");
            var dir = Path.Combine(WorkDir, v);
            await Download(url, zip);
            if (!sha.Equals(await Sha256(zip), StringComparison.OrdinalIgnoreCase))
            {
                File.Delete(zip);
                Report("error", v, "la descarga llegó incompleta");
                return; // descarga incompleta o cambiada: se reintenta en la próxima comprobación
            }
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            ZipFile.ExtractToDirectory(zip, dir);
            File.Delete(zip);
            // El ZIP lleva la carpeta InterpreterPro; se acepta también con los archivos en la raíz.
            var exe = Directory.GetFiles(dir, "InterpreterPro.exe", SearchOption.AllDirectories)
                .OrderBy(f => f.Length).FirstOrDefault();
            if (exe == null) { Report("error", v, "el archivo descargado no contiene el programa"); return; }
            stagedDir = Path.GetDirectoryName(exe);
            ReadyVersion = v;
            Status?.Invoke("ready", v, ManualUrl, "");
        }
        catch (Exception ex)
        {
            // Sin conexión, o aún no hay release: se reintenta más tarde.
            Report("error", "", ex is HttpRequestException or TaskCanceledException ? "sin conexión con GitHub" : ex.Message);
        }
        finally { busy.Release(); }
    }

    async Task Download(string url, string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using var resp = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, stop.Token);
        resp.EnsureSuccessStatusCode();
        await using var src = await resp.Content.ReadAsStreamAsync(stop.Token);
        await using var dst = File.Create(path);
        await src.CopyToAsync(dst, stop.Token);
    }

    static async Task<string> Sha256(string path)
    {
        await using var f = File.OpenRead(path);
        return Convert.ToHexString(await SHA256.HashDataAsync(f)).ToLowerInvariant();
    }

    // Sustituye los archivos del programa por los de la versión descargada. Si algo falla, deja todo como estaba.
    public bool Apply()
    {
        var staged = stagedDir;
        if (staged == null || !Directory.Exists(staged)) return false;
        var done = new List<(string src, string dest, bool hadOld)>();
        try
        {
            foreach (var src in Directory.GetFiles(staged, "*", SearchOption.AllDirectories))
            {
                var rel = Path.GetRelativePath(staged, src);
                if (IsReserved(rel)) continue;
                var dest = Path.Combine(Portable.AppDir, rel);
                Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
                var old = dest + Suffix;
                if (File.Exists(old)) File.Delete(old);
                var hadOld = File.Exists(dest);
                if (hadOld) File.Move(dest, old);
                done.Add((src, dest, hadOld));
                File.Move(src, dest);
            }
        }
        catch
        {
            // El archivo nuevo vuelve a la carpeta descargada (no se borra) para que un nuevo intento pueda usarlo,
            // y el anterior vuelve a su sitio.
            foreach (var (src, dest, hadOld) in Enumerable.Reverse(done))
            {
                try
                {
                    if (File.Exists(dest) && !File.Exists(src)) File.Move(dest, src);
                    else if (File.Exists(dest) && hadOld) File.Delete(dest);
                    if (hadOld) File.Move(dest + Suffix, dest);
                }
                catch { /* se intenta con el resto */ }
            }
            return false;
        }
        stagedDir = null;
        return true;
    }

    // Abre la versión nueva, que espera a que esta se cierre antes de empezar.
    public static void Relaunch(string[] args)
    {
        var exe = Path.Combine(Portable.AppDir, "InterpreterPro.exe");
        var psi = new ProcessStartInfo(exe) { UseShellExecute = false, WorkingDirectory = Portable.AppDir };
        psi.ArgumentList.Add("--esperar");
        psi.ArgumentList.Add(Environment.ProcessId.ToString());
        foreach (var a in args) psi.ArgumentList.Add(a);
        Process.Start(psi);
    }

    // Al abrirse: los archivos «.anterior» de la última actualización pasan a «version-anterior», junto con los que
    // ya no forman parte del programa (las bibliotecas sueltas de las versiones 0.5 y anteriores), y se borra lo que
    // quedó de descargas a medias.
    public static void CleanUp()
    {
        try
        {
            var olds = Directory.GetFiles(Portable.AppDir, "*" + Suffix, SearchOption.AllDirectories)
                .Where(f => !IsReserved(Path.GetRelativePath(Portable.AppDir, f))).ToList();
            var oldDirs = SingleFile ? CultureDirs().Append("runtimes").ToList() : new List<string>();
            var obsolete = Obsolete(oldDirs);
            if (olds.Count > 0 || obsolete.Count > 0)
            {
                var backup = Path.Combine(Portable.AppDir, "version-anterior");
                if (Directory.Exists(backup)) Directory.Delete(backup, true);
                foreach (var f in olds)
                {
                    var rel = Path.GetRelativePath(Portable.AppDir, f);
                    MoveInto(backup, f, rel[..^Suffix.Length]);
                }
                foreach (var f in obsolete) MoveInto(backup, f, Path.GetRelativePath(Portable.AppDir, f));
                foreach (var d in oldDirs)
                {
                    var dir = Path.Combine(Portable.AppDir, d);
                    try { if (Directory.Exists(dir) && !Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories).Any()) Directory.Delete(dir, true); }
                    catch { /* */ }
                }
            }
        }
        catch { /* carpeta de solo lectura */ }
        try { if (Directory.Exists(WorkDir)) Directory.Delete(WorkDir, true); } catch { /* */ }
    }

    static void MoveInto(string backup, string file, string rel)
    {
        var dest = Path.Combine(backup, rel);
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
            File.Move(file, dest);
        }
        catch { /* todavía en uso: se moverá la próxima vez */ }
    }

    // Desde la versión 0.6 el programa es un único InterpreterPro.exe con .NET dentro, más las bibliotecas nativas
    // de WPF (*_cor3.dll) y WebView2Loader.dll. Al actualizar desde la 0.5, la versión anterior solo sustituye los
    // archivos que trae el ZIP nuevo, así que quedan unos 400 archivos suyos (bibliotecas de .NET, carpetas de idiomas
    // y runtimes). Solo se retiran esos tipos de archivo y solo cuando este programa es el .exe único.
#pragma warning disable IL3000 // precisamente: vacío solo dentro del .exe único
    static bool SingleFile => string.IsNullOrEmpty(typeof(Updater).Assembly.Location); // false en una compilación de desarrollo
#pragma warning restore IL3000

    static List<string> Obsolete(List<string> oldDirs)
    {
        var list = new List<string>();
        if (!SingleFile) return list;
        foreach (var f in Directory.GetFiles(Portable.AppDir))
        {
            var name = Path.GetFileName(f);
            var ext = Path.GetExtension(name).ToLowerInvariant();
            if (ext is not (".dll" or ".json" or ".xml" or ".pdb")) continue;
            if (name.EndsWith("_cor3.dll", StringComparison.OrdinalIgnoreCase)) continue;
            if (name.Equals("WebView2Loader.dll", StringComparison.OrdinalIgnoreCase)) continue;
            list.Add(f);
        }
        foreach (var d in oldDirs)
        {
            var dir = Path.Combine(Portable.AppDir, d);
            if (Directory.Exists(dir)) list.AddRange(Directory.GetFiles(dir, "*.dll", SearchOption.AllDirectories));
        }
        return list;
    }

    // Carpetas de idiomas de .NET y WPF (cs, de, es, pt-BR, zh-Hans…): solo contienen archivos *.resources.dll.
    static IEnumerable<string> CultureDirs() =>
        Directory.GetDirectories(Portable.AppDir)
            .Where(d => !IsReserved(Path.GetFileName(d)))
            .Where(d =>
            {
                var files = Directory.GetFiles(d);
                return files.Length > 0 && Directory.GetDirectories(d).Length == 0
                    && files.All(f => f.EndsWith(".resources.dll", StringComparison.OrdinalIgnoreCase));
            })
            .Select(d => Path.GetFileName(d));

    static bool IsReserved(string rel)
    {
        var first = rel.Split(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)[0];
        return Portable.Reserved.Contains(first, StringComparer.OrdinalIgnoreCase);
    }

    public void Dispose()
    {
        stop.Cancel();
        http.Dispose();
    }
}
