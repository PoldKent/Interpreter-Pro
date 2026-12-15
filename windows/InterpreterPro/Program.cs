using System.Windows;

namespace InterpreterPro;

// Interpreter Pro para Windows 11. Opciones (para pruebas):
//   --url <dirección>   página que se abre (predeterminada: la aplicación publicada)
//   --registro          guarda cada lectura de Live Captions con su momento en
//                       %LOCALAPPDATA%\InterpreterPro\registro-live-captions-<fecha>.tsv, para ajustar el modo híbrido
internal static class Program
{
    public const string DefaultUrl = "https://poldkent.github.io/Interpreter-Pro/";

    [STAThread]
    static int Main(string[] args)
    {
        var url = DefaultUrl;
        string? log = null;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--url" && i + 1 < args.Length) url = args[++i];
            else if (args[i] == "--registro")
                log = Path.Combine(MainWindow.DataFolder, $"registro-live-captions-{DateTime.Now:yyyyMMdd-HHmmss}.tsv");
        }
        var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
        var win = new MainWindow(url, log);
        return app.Run(win);
    }
}
