using System.Text;

namespace PruebaLiveCaptions;

internal static class Program
{
    static int Main(string[] args)
    {
        // Lector en otro escritorio (lo abre la propia prueba de la fase 0).
        var at = Array.IndexOf(args, "--lector");
        if (at >= 0 && at + 1 < args.Length) return Reader.Run(args[at + 1]);

        Console.OutputEncoding = Encoding.UTF8;
        bool noAsk = args.Contains("--sin-preguntas");
        // Por defecto, la prueba de precisión (web frente a Live Captions). «--fase0» ejecuta la prueba de la fase 0.
        bool fase0 = args.Contains("--fase0");
        Console.Title = fase0 ? "Interpreter Pro · Prueba de Live Captions (fase 0)" : "Interpreter Pro · Prueba de precisión";
        var report = new Report { Heading = fase0 ? "Prueba de Live Captions (fase 0)" : "Prueba de precisión (web frente a Live Captions)" };
        Probe? probe = fase0 ? new Probe(report, ask: !noAsk) : null;
        // «--exigente»: la prueba exigente sin preguntar (si no, el programa pregunta cuál hacer).
        var precision = fase0 ? null : new Precision(report, ask: !noAsk, exigente: args.Contains("--exigente"));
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
            try { probe?.Abort(); } catch { /* se cierra igualmente */ }
            Save();
        };
        int code;
        try { code = fase0 ? probe!.Run() : precision!.Run(); }
        catch (Exception ex) { report.Line("Error inesperado: " + ex); code = 1; }
        Save();
        Console.WriteLine("Pulse Enter para cerrar.");
        Console.ReadLine();
        return code;
    }
}
