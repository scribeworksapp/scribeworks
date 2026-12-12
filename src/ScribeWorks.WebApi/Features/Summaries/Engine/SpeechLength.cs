using System.Text;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// How much speech a transcript holds, in "words", the same in every language. Text with spaces counts its space-separated words.
// A script written without spaces (Thai, Lao, Khmer, Burmese, Chinese, Japanese kana) counts its characters, divided by that
// script's average word length, so the 80-word minimum means about the same amount of speech in Thai as in English.
public static class SpeechLength
{
    public const int MIN_WORDS = 80;

    public static int Words(IEnumerable<string> texts) => (int)(Exact(texts) + 1e-9);

    // The same count without rounding down, so shares of a mixed recording can be compared without each line losing a fraction.
    public static double Exact(IEnumerable<string> texts)
    {
        var words = 0;
        var characters = new Dictionary<double, int>();
        foreach (var text in texts)
        {
            words += WordsIn(text, characters);
        }
        return words + characters.Sum(p => p.Value / p.Key);
    }

    public static bool IsLongEnough(IEnumerable<string> texts) => Words(texts) >= MIN_WORDS;

    private static int WordsIn(string text, Dictionary<double, int> characters)
    {
        var total = 0;
        var inWord = false;
        foreach (var rune in text.EnumerateRunes())
        {
            var perWord = CharactersPerWord(rune.Value);
            if (perWord > 0)
            {
                characters[perWord] = characters.GetValueOrDefault(perWord) + 1;
                inWord = false;
            }
            else if (Rune.IsWhiteSpace(rune))
            {
                inWord = false;
            }
            else if (Rune.IsLetterOrDigit(rune) && !inWord)
            {
                total += 1;
                inWord = true;
            }
        }
        return total;
    }

    // Average characters (code points) in a spoken word; 0 for a script that is written with spaces.
    private static double CharactersPerWord(int code) => code switch
    {
        >= 0x0E00 and <= 0x0E7F => 4.5, // Thai
        >= 0x0E80 and <= 0x0EFF => 4.5, // Lao
        >= 0x1000 and <= 0x109F => 5.0, // Burmese
        >= 0x1780 and <= 0x17FF => 5.0, // Khmer
        >= 0x3040 and <= 0x30FF => 2.5, // Hiragana and Katakana
        >= 0x3400 and <= 0x4DBF => 1.7, // Han (extension A)
        >= 0x4E00 and <= 0x9FFF => 1.7, // Han
        >= 0x20000 and <= 0x2A6DF => 1.7, // Han (extension B)
        _ => 0,
    };
}
