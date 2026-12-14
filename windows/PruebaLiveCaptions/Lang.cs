using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace PruebaLiveCaptions;

// Idioma aproximado de un texto: cuenta palabras frecuentes de cada idioma. Basta para saber si Live Captions
// está escribiendo en inglés o en español; un texto forzado al idioma equivocado sale con palabras del otro.
internal static class Lang
{
    const string EnWords = "the of and to in is it you that was for on are with as his they be at one have this from " +
        "or had by but what some we can out other were all there when up use your how said an each she which do their if will way " +
        "about many then them would so these her him has see could make than been its now my over did down only today good morning " +
        "better feeling week next doctor patient test again much live captions very well thank";

    const string EsWords = "de la que el en y los se del las un por con una su para es al lo como mas pero sus le ya o " +
        "este si porque esta muy sin sobre tambien hasta hay donde quien desde todo nos durante todos uno les ni ese eso ellos esto " +
        "antes unos yo otro otra el tanto esa estos mucho nada muchos cual poco ella estar estas algo mi mis tu te usted ustedes hoy " +
        "dias buenos bien esta son estoy prueba subtitulos vivo paciente siente mejor medico vera vez proxima semana";

    static readonly HashSet<string> En = new(EnWords.Split(' '));
    static readonly HashSet<string> Es = new(EsWords.Split(' '));

    static readonly Regex Word = new(@"[\p{L}']+", RegexOptions.Compiled);

    public static string Fold(string s)
    {
        var d = s.ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var c in d) if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) sb.Append(c);
        return sb.ToString();
    }

    // Palabras del texto, en minúsculas y sin tildes.
    public static List<string> Words(string text) => Word.Matches(Fold(text)).Select(m => m.Value).ToList();

    // Últimas n palabras del texto.
    public static List<string> Tail(string text, int n)
    {
        var w = Words(text);
        return w.Count <= n ? w : w.GetRange(w.Count - n, n);
    }

    public static bool Common(string word) => En.Contains(word) || Es.Contains(word);

    public static (int en, int es) Score(IEnumerable<string> words)
    {
        int en = 0, es = 0;
        foreach (var w in words) { if (En.Contains(w)) en++; if (Es.Contains(w)) es++; }
        return (en, es);
    }

    // ¿Las últimas palabras están claramente en el idioma pedido?
    public static bool Is(string text, string lang)
    {
        var (en, es) = Score(Tail(text, 25));
        return lang == "en" ? en >= 4 && en >= es + 3 : es >= 4 && es >= en + 3;
    }

    public static string Name(string lang) => lang == "en" ? "inglés" : "español";

    // Nombre del idioma tal como aparece en la ventana de Live Captions («Inglés (Estados Unidos)», «Español (México)»).
    public static Regex Label(string lang) => lang == "en"
        ? new(@"(?i)(ingl[eé]s|english)")
        : new(@"(?i)(espa[nñ]ol|spanish)");
    public static string Other(string lang) => lang == "en" ? "es" : "en";
}
