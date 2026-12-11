using System.Diagnostics;
using System.Text;
using System.Windows.Automation;

namespace PruebaLiveCaptions;

// Lector de Live Captions que corre en otro escritorio de Windows. UI Automation solo ve las ventanas del
// escritorio del proceso que la usa, así que el programa se abre a sí mismo allí con «--lector <archivo>»
// y escribe en ese archivo el texto de cada ventana de Live Captions que encuentra.
internal static class Reader
{
    static string Esc(string? s) => s == null ? "\u0001" : s.Replace("\\", "\\\\").Replace("\t", "\\t").Replace("\r", "").Replace("\n", "\\n");
    static string? Unesc(string s) => s == "\u0001" ? null : s.Replace("\\n", "\n").Replace("\\t", "\t").Replace("\\\\", "\\");

    // Modo lector: hasta que exista «<archivo>.fin» o pasen 4 minutos.
    public static int Run(string path)
    {
        var sw = Stopwatch.StartNew();
        var last = new Dictionary<int, string>();
        long beat = -1;
        using var fs = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete);
        using var w = new StreamWriter(fs, new UTF8Encoding(false)) { AutoFlush = true };
        while (sw.Elapsed.TotalMinutes < 4 && !File.Exists(path + ".fin"))
        {
            var wins = Lc.Windows();
            foreach (var win in wins)
            {
                var (cap, ready) = win.State();
                var line = $"{win.Pid}\t{Esc(cap)}\t{Esc(ready)}";
                if (last.TryGetValue(win.Pid, out var prev) && prev == line) continue;
                last[win.Pid] = line;
                w.WriteLine($"{sw.ElapsedMilliseconds}\tW\t{line}");
            }
            if (sw.ElapsedMilliseconds / 1000 != beat)
            {
                beat = sw.ElapsedMilliseconds / 1000;
                w.WriteLine($"{sw.ElapsedMilliseconds}\tHB\t{wins.Count}");
            }
            Thread.Sleep(40);
        }
        return 0;
    }

    // Lado del programa principal: lee lo que el lector va escribiendo.
    public sealed class Client
    {
        readonly string path;
        long pos;
        string partial = "";
        public int Windows { get; private set; } = -1;
        public int Beats { get; private set; }
        public readonly Dictionary<int, (string? Caption, string? Ready)> Latest = new();

        public Client(string path) { this.path = path; }

        public void Poll()
        {
            try
            {
                if (!File.Exists(path)) return;
                using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                if (fs.Length <= pos) return;
                fs.Seek(pos, SeekOrigin.Begin);
                var bytes = new byte[fs.Length - pos];
                int n = fs.Read(bytes, 0, bytes.Length);
                pos += n;
                var text = partial + Encoding.UTF8.GetString(bytes, 0, n);
                var lines = text.Split('\n');
                partial = lines[^1];
                foreach (var raw in lines[..^1])
                {
                    var f = raw.TrimEnd('\r').Split('\t');
                    if (f.Length >= 3 && f[1] == "HB") { Windows = int.TryParse(f[2], out var c) ? c : -1; Beats++; }
                    else if (f.Length >= 5 && f[1] == "W" && int.TryParse(f[2], out var pid)) Latest[pid] = (Unesc(f[3]), Unesc(f[4]));
                }
            }
            catch { /* el archivo se está escribiendo */ }
        }

        public string? Caption(int pid) { Poll(); return Latest.TryGetValue(pid, out var v) ? v.Caption : null; }
    }
}
