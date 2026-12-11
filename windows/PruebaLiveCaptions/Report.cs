using System.Text;

namespace PruebaLiveCaptions;

// Informe de la prueba: un resumen arriba y el registro completo debajo. Se guarda en el Escritorio.
internal sealed class Report
{
    readonly List<(string Key, string Value)> summary = new();
    readonly StringBuilder log = new();
    readonly DateTime start = DateTime.Now;

    public void Title(string text)
    {
        Console.WriteLine();
        Console.ForegroundColor = ConsoleColor.Cyan;
        Console.WriteLine("== " + text);
        Console.ResetColor();
        log.AppendLine().AppendLine("== " + text);
    }

    public void Line(string text)
    {
        Console.WriteLine(text);
        log.AppendLine($"[{Elapsed()}] {text}");
    }

    // Solo en el archivo (árboles de UI Automation, listas largas).
    public void Detail(string text) => log.AppendLine(text);

    public void Result(string key, string value)
    {
        summary.Add((key, value));
        Console.ForegroundColor = ConsoleColor.Green;
        Console.WriteLine($"   » {key}: {value}");
        Console.ResetColor();
        log.AppendLine($"[{Elapsed()}] RESULTADO {key}: {value}");
    }

    string Elapsed() => (DateTime.Now - start).ToString(@"mm\:ss\.f");

    public string Save()
    {
        var sb = new StringBuilder();
        sb.AppendLine("Interpreter Pro · Prueba de Live Captions (fase 0)");
        sb.AppendLine($"Fecha: {start:yyyy-MM-dd HH:mm}");
        sb.AppendLine();
        sb.AppendLine("RESUMEN");
        foreach (var (k, v) in summary) sb.AppendLine($"- {k}: {v}");
        sb.AppendLine();
        sb.AppendLine("REGISTRO COMPLETO");
        sb.Append(log);
        var dir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) dir = AppContext.BaseDirectory;
        var path = Path.Combine(dir, $"InterpreterPro-prueba-LiveCaptions-{start:yyyyMMdd-HHmm}.txt");
        File.WriteAllText(path, sb.ToString(), new UTF8Encoding(true));
        return path;
    }
}
