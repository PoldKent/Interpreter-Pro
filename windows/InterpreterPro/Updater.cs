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

    // (estado: ready | manual, versión, dirección para descargarla a mano)
    public event Action<string, string, string>? Status;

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

    async Task Check()
    {
        if (!await busy.WaitAsync(0)) return;
        try
        {
            using var doc = JsonDocument.Parse(await http.GetStringAsync(ManifestUrl, stop.Token));
            var root = doc.RootElement;
            var version = Version.Parse(root.GetProperty("version").GetString() ?? "0.0.0");
            var url = root.GetProperty("url").GetString() ?? "";
            var sha = (root.GetProperty("sha256").GetString() ?? "").ToLowerInvariant();
            if (root.TryGetProperty("page", out var p) && p.GetString() is { Length: > 0 } page) ManualUrl = page;
            if (version <= current) return;
            var v = version.ToString(3);
            if (ReadyVersion == v) return;
            if (!url.StartsWith("https://github.com/PoldKent/Interpreter-Pro/", StringComparison.OrdinalIgnoreCase)) return;

            if (!Portable.CanWrite(WorkDir) || !Portable.CanWrite(Portable.AppDir))
            {
                ManualVersion = v;
                Status?.Invoke("manual", v, ManualUrl);
                return;
            }

            var zip = Path.Combine(WorkDir, $"InterpreterPro-Windows-{v}.zip");
            var dir = Path.Combine(WorkDir, v);
            await Download(url, zip);
            if (!sha.Equals(await Sha256(zip), StringComparison.OrdinalIgnoreCase))
            {
                File.Delete(zip);
                return; // descarga incompleta o cambiada: se reintenta en la próxima comprobación
            }
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            ZipFile.ExtractToDirectory(zip, dir);
            File.Delete(zip);
            // El ZIP lleva la carpeta InterpreterPro; se acepta también con los archivos en la raíz.
            var exe = Directory.GetFiles(dir, "InterpreterPro.exe", SearchOption.AllDirectories)
                .OrderBy(f => f.Length).FirstOrDefault();
            if (exe == null) return;
            stagedDir = Path.GetDirectoryName(exe);
            ReadyVersion = v;
            Status?.Invoke("ready", v, ManualUrl);
        }
        catch { /* sin conexión, o aún no hay release: se reintenta más tarde */ }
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
        var done = new List<(string dest, bool hadOld)>();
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
                done.Add((dest, hadOld));
                File.Move(src, dest);
            }
        }
        catch
        {
            foreach (var (dest, hadOld) in Enumerable.Reverse(done))
            {
                try
                {
                    if (File.Exists(dest)) File.Delete(dest);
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

    // Al abrirse: los archivos «.anterior» de la última actualización pasan a «version-anterior» y se borra lo
    // que quedó de descargas a medias.
    public static void CleanUp()
    {
        try
        {
            var olds = Directory.GetFiles(Portable.AppDir, "*" + Suffix, SearchOption.AllDirectories)
                .Where(f => !IsReserved(Path.GetRelativePath(Portable.AppDir, f))).ToList();
            if (olds.Count > 0)
            {
                var backup = Path.Combine(Portable.AppDir, "version-anterior");
                if (Directory.Exists(backup)) Directory.Delete(backup, true);
                foreach (var f in olds)
                {
                    var rel = Path.GetRelativePath(Portable.AppDir, f);
                    var dest = Path.Combine(backup, rel[..^Suffix.Length]);
                    try
                    {
                        Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
                        File.Move(f, dest);
                    }
                    catch { /* todavía en uso: se moverá la próxima vez */ }
                }
            }
        }
        catch { /* carpeta de solo lectura */ }
        try { if (Directory.Exists(WorkDir)) Directory.Delete(WorkDir, true); } catch { /* */ }
    }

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
