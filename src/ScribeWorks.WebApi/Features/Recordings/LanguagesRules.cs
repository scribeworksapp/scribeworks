using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings;

// The rules for the languages a phone sends with a recording (K6): spans of the languages that were on, and a language on each line.
public static partial class LanguagesRules
{
    public const int MAX_SPANS = 200;

    public const int MAX_CODES = 33;

    [GeneratedRegex("^[A-Za-z]{2,8}$")]
    private static partial Regex CodePattern();

    // AG0020 wants a collection never null, but "no spans" and "an empty list" mean different things to a page: null is how a recording says it has none.
#pragma warning disable AG0020
    // Null when the phone sent none (or an empty list). Otherwise the spans with their codes in lower case.
    public static IReadOnlyList<RecordingLanguageSpan>? Validate(IReadOnlyList<LanguageSpanInput>? spans, long durationMs)
    {
        if (spans is not { Count: > 0 })
        {
            return null;
        }

        if (spans.Count > MAX_SPANS)
        {
            throw Bad($"Languages must have at most {MAX_SPANS} spans.");
        }

        if (spans[0].FromMs != 0)
        {
            throw Bad("The first span must start at 0.");
        }

        var result = new List<RecordingLanguageSpan>(spans.Count);
        var previous = -1L;
        foreach (var span in spans)
        {
            if (span.FromMs <= previous || span.FromMs > durationMs)
            {
                throw Bad("Span times must ascend and not pass DurationMs.");
            }

            previous = span.FromMs;
            result.Add(new RecordingLanguageSpan(span.FromMs, ValidCodes(span.Codes)));
        }

        return result;
    }
#pragma warning restore AG0020

    // A line's language: null when absent, else 2 to 8 letters in lower case.
    public static string? ValidLineLanguage(string? language)
    {
        if (language == null)
        {
            return null;
        }

        return CodePattern().IsMatch(language)
            ? language.ToLowerInvariant()
            : throw new BadRequestException("A segment language must be 2 to 8 letters.", "segments");
    }

    private static List<string> ValidCodes(IReadOnlyList<string>? codes)
    {
        if (codes == null)
        {
            throw Bad("Every span needs a list of codes.");
        }

        if (codes.Count > MAX_CODES)
        {
            throw Bad($"A span must have at most {MAX_CODES} codes.");
        }

        if (codes.Any(c => c == null || !CodePattern().IsMatch(c)))
        {
            throw Bad("A language code must be 2 to 8 letters.");
        }

        return codes.Select(c => c.ToLowerInvariant()).ToList();
    }

    private static BadRequestException Bad(string message) => new(message, "languages");
}
