using System.Diagnostics;

namespace PruebaLiveCaptions;

// Consumo de procesador y memoria de los procesos de Live Captions durante un intervalo.
internal sealed class Sampler
{
    readonly Dictionary<int, TimeSpan> cpu0 = new();
    readonly Stopwatch wall = Stopwatch.StartNew();

    public Sampler()
    {
        foreach (var p in Lc.Processes())
        {
            try { cpu0[p.Id] = p.TotalProcessorTime; } catch { /* sin acceso */ }
        }
    }

    public string Finish()
    {
        double secs = wall.Elapsed.TotalSeconds;
        var parts = new List<string>();
        double total = 0; long mem = 0;
        foreach (var p in Lc.Processes())
        {
            try
            {
                if (!cpu0.TryGetValue(p.Id, out var c0)) continue;
                var used = (p.TotalProcessorTime - c0).TotalSeconds;
                var pct = used / secs / Environment.ProcessorCount * 100;
                total += pct; mem += p.WorkingSet64;
                parts.Add($"pid {p.Id}: {pct:0.0} % del procesador, {p.WorkingSet64 / 1048576} MB");
            }
            catch { /* cerrado */ }
        }
        return $"{total:0.0} % del procesador en total, {mem / 1048576} MB ({string.Join("; ", parts)}) durante {secs:0} s";
    }
}
