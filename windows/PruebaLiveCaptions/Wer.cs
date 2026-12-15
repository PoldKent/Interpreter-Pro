using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace PruebaLiveCaptions;

// Tasa de error de palabra (WER), con la misma normalización que js/bench-core.js, para que las cifras de
// Live Captions y del motor web sean comparables: minúsculas, sin tildes (salvo la ñ), sin signos.
internal static class Wer
{
    static readonly Regex NotWord = new(@"[^a-z0-9ñ ]+", RegexOptions.Compiled);
    static readonly Regex Digits = new(@"\d+", RegexOptions.Compiled);
    // Abreviaturas que unos escriben y otros no («Dr.» / «Doctor»), igual que js/bench-core.js.
    static readonly Dictionary<string, string> Abbr = new() { ["dr"] = "doctor", ["mr"] = "mister", ["st"] = "saint" };

    // Cifras escritas con letras en inglés o en español (Live Captions escribe «55»; la referencia, «fifty five»),
    // igual que spellNumbers en js/bench-core.js. De 0 a 999 999.
    static readonly string[] En1 = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".Split(' ');
    static readonly string[] En10 = ",,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety".Split(',');
    static readonly string[] Es1 = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve".Split(' ');
    static readonly string[] Es10 = ",,,treinta,cuarenta,cincuenta,sesenta,setenta,ochenta,noventa".Split(',');
    static readonly string[] Es100 = ",ciento,doscientos,trescientos,cuatrocientos,quinientos,seiscientos,setecientos,ochocientos,novecientos".Split(',');
    static string EnNum(int n) =>
        n < 20 ? En1[n]
        : n < 100 ? En10[n / 10] + (n % 10 != 0 ? " " + En1[n % 10] : "")
        : n < 1000 ? En1[n / 100] + " hundred" + (n % 100 != 0 ? " " + EnNum(n % 100) : "")
        : EnNum(n / 1000) + " thousand" + (n % 1000 != 0 ? " " + EnNum(n % 1000) : "");
    static string EsNum(int n) =>
        n < 30 ? Es1[n]
        : n < 100 ? Es10[n / 10] + (n % 10 != 0 ? " y " + Es1[n % 10] : "")
        : n == 100 ? "cien"
        : n < 1000 ? Es100[n / 100] + (n % 100 != 0 ? " " + EsNum(n % 100) : "")
        : (n / 1000 == 1 ? "mil" : EsNum(n / 1000) + " mil") + (n % 1000 != 0 ? " " + EsNum(n % 1000) : "");
    // «11:00» o «23:00 h» se leen como la hora sola: el «:00» y la «h» no se pronuncian.
    static readonly Regex Hours = new(@"(\d{1,2}):00(\s*h\b\.?)?", RegexOptions.IgnoreCase);
    public static string SpellNumbers(string text, string lang) =>
        Digits.Replace(Hours.Replace(text ?? "", "$1"), m => int.TryParse(m.Value, out var n) && n < 1_000_000 ? " " + (lang == "es" ? EsNum(n) : EnNum(n)) + " " : m.Value);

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
        return s.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(w => Abbr.TryGetValue(w, out var a) ? a : w).ToList();
    }

    public sealed record Result(int Dist, int RefWords, int HypWords, double Rate);

    // lang: idioma de la transcripción (para escribir sus cifras con letras); null = sin convertir.
    public static Result Score(string refText, string hypText, string? lang = null)
    {
        var r = Words(refText);
        var h = Words(lang == null ? hypText : SpellNumbers(hypText, lang));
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
