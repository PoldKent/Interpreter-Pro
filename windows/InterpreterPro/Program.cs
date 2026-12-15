using System.Diagnostics;
using System.Windows;

namespace InterpreterPro;

// Interpreter Pro para Windows (portable: Windows 10 versión 2004 o posterior y Windows 11). Opciones (para pruebas):
//   --url <dirección>   página que se abre (predeterminada: la aplicación publicada)
//   --registro          guarda cada lectura de Live Captions con su momento en
//                       datos\registro-live-captions-<fecha>.tsv, para ajustar el modo híbrido
//   --esperar <pid>     espera a que se cierre ese proceso (la versión anterior, tras una actualización)
internal static class Program
{
    public const string DefaultUrl = "https://poldkent.github.io/Interpreter-Pro/";

    [STAThread]
    static int Main(string[] args)
    {
        var url = DefaultUrl;
        string? log = null;
        var keep = new List<string>();
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--url" && i + 1 < args.Length) { url = args[++i]; keep.Add("--url"); keep.Add(url); }
            else if (args[i] == "--registro")
            {
                log = Path.Combine(Portable.DataDir, $"registro-live-captions-{DateTime.Now:yyyyMMdd-HHmmss}.tsv");
                keep.Add("--registro");
            }
            else if (args[i] == "--esperar" && i + 1 < args.Length && int.TryParse(args[++i], out var pid)) WaitFor(pid);
        }
        Updater.CleanUp();
        var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
        var win = new MainWindow(url, log, keep.ToArray());
        return app.Run(win);
    }

    static void WaitFor(int pid)
    {
        try { using var p = Process.GetProcessById(pid); p.WaitForExit(15000); }
        catch { /* ya se cerró */ }
    }
}
