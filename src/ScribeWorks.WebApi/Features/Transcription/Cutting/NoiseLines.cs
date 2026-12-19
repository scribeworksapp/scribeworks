using System.Text.RegularExpressions;

namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// Port of the phone's noiseLines.ts: lines a model makes up from silence or noise, which must not be stored.
internal static partial class NoiseLines
{
    // A phrase quieter than this (dBFS, the phrase level) counts as quiet for the silence-phrase rule.
    public const double QUIET_PHRASE_DB = -36;

    private const int MAX_UNCLOSED_LABEL_WORDS = 4;

    // Phrases Whisper makes up from silence. Compared lower-cased, with punctuation and symbols around them ignored.
    private static readonly HashSet<string> _silencePhrases =
    [
        "thank you",
        "thank you very much",
        "thank you so much",
        "thanks",
        "thanks for watching",
        "thank you for watching",
        "bye",
        "bye bye",
    ];

    // True when a decoded line is noise and must not be stored. levelDb is the line's phrase level, or null when unknown; a rule that
    // needs the level never drops a line whose level is null.
    public static bool IsNoise(string text, double? levelDb)
    {
        var trimmed = text.Trim();
        if (!HasLetterOrDigit().IsMatch(trimmed) && !HasOpeningBracket().IsMatch(trimmed))
        {
            return true;
        }
        if (IsLabel(trimmed))
        {
            return true;
        }
        return levelDb is { } level && level < QUIET_PHRASE_DB && IsSilencePhrase(trimmed);
    }

    private static bool IsLabel(string text)
    {
        if (ClosedLabel().IsMatch(text))
        {
            return true;
        }
        if (!OpenLabel().IsMatch(text))
        {
            return false;
        }
        return Whitespace().Split(text[1..].Trim()).Count(w => w.Length > 0) <= MAX_UNCLOSED_LABEL_WORDS;
    }

    private static bool IsSilencePhrase(string text)
    {
        var plain = NotWordCharacter().Replace(text.ToLowerInvariant(), " ");
        var words = string.Join(' ', Whitespace().Split(plain).Where(w => w.Length > 0));
        return _silencePhrases.Contains(words);
    }

    // One bracketed or parenthesised label and nothing else, such as [static] or (laughs).
    [GeneratedRegex(@"^[\[(][^\[\]()]*[\])]\z")]
    private static partial Regex ClosedLabel();

    // An opening bracket that was never closed, such as "(saw buzzing".
    [GeneratedRegex(@"^[\[(][^\[\]()]*\z")]
    private static partial Regex OpenLabel();

    [GeneratedRegex(@"[\p{L}\p{N}]")]
    private static partial Regex HasLetterOrDigit();

    [GeneratedRegex(@"[\[(]")]
    private static partial Regex HasOpeningBracket();

    [GeneratedRegex(@"[^\p{L}\p{N}'\s]")]
    private static partial Regex NotWordCharacter();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();
}
