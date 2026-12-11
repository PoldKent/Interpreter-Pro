using System.Text;

namespace PruebaLiveCaptions;

internal static class Program
{
    static int Main(string[] args)
    {
        // Lector en otro escritorio (lo abre la propia prueba).
        var at = Array.IndexOf(args, "--lector");
        if (at >= 0 && at + 1 < args.Length) return Reader.Run(args[at + 1]);

        Console.OutputEncoding = Encoding.UTF8;
        Console.Title = "Interpreter Pro · Prueba de Live Captions";
        var report = new Report();
        var probe = new Probe(report, ask: !args.Contains("--sin-preguntas"));
        var saved = false;
        void Save()
        {
            if (saved) return;
            saved = true;
            var path = report.Save();
            Console.WriteLine();
            Console.WriteLine("Informe guardado en: " + path);
            Console.WriteLine("Envíe ese archivo en el chat del proyecto.");
        }
        Console.CancelKeyPress += (_, e) =>
        {
            try { probe.Abort(); } catch { /* se cierra igualmente */ }
            Save();
        };
        int code;
        try { code = probe.Run(); }
        catch (Exception ex) { report.Line("Error inesperado: " + ex); code = 1; }
        Save();
        Console.WriteLine("Pulse Enter para cerrar.");
        Console.ReadLine();
        return code;
    }
}
