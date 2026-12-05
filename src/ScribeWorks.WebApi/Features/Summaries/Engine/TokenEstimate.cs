namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Splitting without a tokenizer (D24): a token is a quarter of a character, and a part uses at most 60% of the model's
// window, leaving the rest for the template, the notes' instructions and the answer.
public static class TokenEstimate
{
    public const int CHARACTERS_PER_TOKEN = 4;

    public const double WINDOW_SHARE_PER_PART = 0.6;

    // Timed transcript text (a word is about 5.5 letters and a space, and each segment carries a time) runs to about 7
    // characters a word. It makes 9,000 words at an 8,192 window come to 4 parts, as Settings promises.
    public const int CHARACTERS_PER_WORD = 7;

    public static int TokensOf(long characters)
        => checked((int)Math.Min(int.MaxValue, (characters + CHARACTERS_PER_TOKEN - 1) / CHARACTERS_PER_TOKEN));

    public static int PartBudgetTokens(int contextTokens)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(contextTokens, 1);
        return Math.Max(1, (int)(contextTokens * WINDOW_SHARE_PER_PART));
    }

    // How many parts a transcript of this many characters needs: 1 when it fits in one part, never 0.
    public static int PartsFor(long characters, int contextTokens)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(characters);
        var budget = (long)PartBudgetTokens(contextTokens);
        return (int)Math.Max(1, (TokensOf(characters) + budget - 1) / budget);
    }

    public static int PartsForWords(long words, int contextTokens)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(words);
        return PartsFor(words * CHARACTERS_PER_WORD, contextTokens);
    }
}
