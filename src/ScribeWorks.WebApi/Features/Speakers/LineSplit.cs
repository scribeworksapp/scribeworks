namespace ScribeWorks.WebApi.Features.Speakers;

// Pure helpers for cutting a line in two (D12: the time of the second part is estimated, not measured).
public static class LineSplit
{
    private const int ROUND_MS = 100;

    // True when atChar is the first letter of a word inside the text: not at either end, after a space, before a letter.
    public static bool IsWordStart(string text, int atChar)
        => atChar > 0
            && atChar < text.Length
            && char.IsWhiteSpace(text[atChar - 1])
            && !char.IsWhiteSpace(text[atChar]);

    // Where the second part starts: the line's start plus its length of time times how far into the text the cut is, rounded to
    // 100 ms and kept inside the line.
    public static long StartOfSecondPart(long startMs, long endMs, int atChar, int textLength)
    {
        var estimate = startMs + ((endMs - startMs) * (double)atChar / textLength);
        var rounded = (long)(Math.Round(estimate / ROUND_MS, MidpointRounding.AwayFromZero) * ROUND_MS);
        return Math.Clamp(rounded, startMs, endMs);
    }
}
