namespace ScribeWorks.WebApi.Infrastructure;

// English names of the languages the phone can send (the 33 it lists, plus the two summaries already named), by code.
public static class LanguageNames
{
    private static readonly Dictionary<string, string> Names = new(StringComparer.OrdinalIgnoreCase)
    {
        ["ar"] = "Arabic", ["bg"] = "Bulgarian", ["hr"] = "Croatian", ["cs"] = "Czech", ["da"] = "Danish", ["nl"] = "Dutch",
        ["en"] = "English", ["et"] = "Estonian", ["fi"] = "Finnish", ["fr"] = "French", ["de"] = "German", ["el"] = "Greek",
        ["hi"] = "Hindi", ["hu"] = "Hungarian", ["id"] = "Indonesian", ["it"] = "Italian", ["ja"] = "Japanese", ["ko"] = "Korean",
        ["lv"] = "Latvian", ["lt"] = "Lithuanian", ["mt"] = "Maltese", ["pl"] = "Polish", ["pt"] = "Portuguese", ["ro"] = "Romanian",
        ["ru"] = "Russian", ["sk"] = "Slovak", ["sl"] = "Slovenian", ["es"] = "Spanish", ["sv"] = "Swedish", ["th"] = "Thai",
        ["tr"] = "Turkish", ["uk"] = "Ukrainian", ["vi"] = "Vietnamese", ["yue"] = "Cantonese", ["zh"] = "Chinese",
    };

    public static bool TryGetName(string code, out string name) => Names.TryGetValue(code, out name!);

    // The name, or the code itself when it isn't one the phone lists.
    public static string NameOf(string code) => Names.GetValueOrDefault(code, code);
}
