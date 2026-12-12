namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// Words Light and Polished may drop without changing what was said. The meaning guard does not count them as lost.
// Only hesitation sounds and empty discourse words, for English and the other languages the phone's speech model offers.
// A word that also means something in some language ("ben", "à", "este", "em", "hum", "anu", "типа") is left out: a wrong entry would hide a real loss.
public static class Fillers
{
    private static readonly HashSet<string> Words = new(StringComparer.Ordinal)
    {
        // English
        "um", "umm", "uh", "uhh", "uhm", "er", "erm", "ah", "eh", "hmm", "mm", "mmm", "mhm",
        "like", "basically", "literally", "actually", "just", "well", "so", "okay", "ok", "yeah", "kinda", "sorta",
        // Spanish, French, German, Italian, Portuguese, Dutch
        "ehm", "euh", "heu", "äh", "ähm", "öh", "hm", "mh", "mmh", "ehh", "ahn", "ãh",
        // Russian
        "ээ", "эээ", "эм", "мм", "гм", "хм", "ну",
        // Korean, Hindi
        "음", "어", "흠", "으음", "उम", "उम्म", "अम्म", "हम्म", "अं",
        // Indonesian, Vietnamese
        "emm", "ờ", "ừm", "ừmm", "ờm", "ơ",
    };

    // Phrases of the scripts written without spaces (Thai, Japanese, Chinese). The guard removes them before it compares
    // character pairs. Short ones that sit inside real words (Thai "อ่า" in "อ่าน", Chinese "额" in "金额") are left out.
    private static readonly string[] SpacelessPhrases =
    [
        "เอ่อ", "เอ้อ", "เออ", "อืม",
        "えーと", "えっと", "ええと", "あのー", "そのー", "うーん", "まあ",
        "呃", "嗯",
    ];

    // The word must already be lower-case, without punctuation.
    public static bool Contains(string word) => Words.Contains(word);

    public static string RemoveSpacelessPhrases(string text)
        => SpacelessPhrases.Aggregate(text, (current, phrase) => current.Replace(phrase, string.Empty, StringComparison.Ordinal));
}
