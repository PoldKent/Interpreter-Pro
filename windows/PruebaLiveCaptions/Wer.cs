using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace PruebaLiveCaptions;

// Tasa de error de palabra (WER), con la misma normalización que js/bench-core.js, para que las cifras de
// Live Captions y del motor web sean comparables: minúsculas, sin tildes (salvo la ñ), sin signos.
internal static class Wer
{
    static readonly Regex NotWord = new(@"[^a-z0-9ñ ]+", RegexOptions.Compiled);

    public static List<string> Words(string text)
    {
        var d = (text ?? "").ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var ch in d)
        {
            var cat = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (cat == UnicodeCategory.NonSpacingMark) { if (ch == '̃') sb.Append('~'); continue; }
            sb.Append(ch);
        }
        var s = NotWord.Replace(sb.ToString().Replace("n~", "ñ"), " ");
        return s.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
    }

    public sealed record Result(int Dist, int RefWords, int HypWords, double Rate);

    public static Result Score(string refText, string hypText)
    {
        var r = Words(refText);
        var h = Words(hypText);
        int n = r.Count, m = h.Count;
        var prev = new int[m + 1];
        var cur = new int[m + 1];
        for (int j = 0; j <= m; j++) prev[j] = j;
        for (int i = 1; i <= n; i++)
        {
            cur[0] = i;
            for (int j = 1; j <= m; j++)
            {
                int sub = prev[j - 1] + (r[i - 1] == h[j - 1] ? 0 : 1);
                int ins = cur[j - 1] + 1;
                int del = prev[j] + 1;
                cur[j] = Math.Min(sub, Math.Min(ins, del));
            }
            (prev, cur) = (cur, prev);
        }
        int dist = prev[m];
        double rate = n > 0 ? (double)dist / n : (m > 0 ? 1 : 0);
        return new Result(dist, n, m, rate);
    }

    public static string Pct(double rate) => (rate * 100).ToString("0.0", CultureInfo.GetCultureInfo("es-ES")) + " %";
}
