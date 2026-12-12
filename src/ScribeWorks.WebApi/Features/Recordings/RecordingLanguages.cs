using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings;

// What the page says about a recording's languages (K6, D5, D6, D18): the languages heard on its lines, how the words were shared,
// and the spans of languages that were on. Words are counted by SpeechLength's rule, so Thai without spaces is not one word a line.
public static class RecordingLanguages
{
    // Null when the recording has no spans and no line has a language: the page is then as it was before languages.
    public static RecordingLanguagesView? For(Recording recording, IReadOnlyList<RecordingSegment> segments)
    {
        var spans = recording.Languages ?? [];
        var heard = Shares(segments);
        if (spans.Count == 0 && heard.Count == 0)
        {
            return null;
        }

        var label = heard.Count > 0 ? Join(heard.Select(h => h.Code)) : Join(spans.SelectMany(s => s.Codes).Distinct());
        var heardLabel = heard.Count > 0 ? $"Heard: {string.Join(" · ", heard.Select(h => $"{LanguageNames.NameOf(h.Code)} {PercentText(h)}"))} of the words" : null;
        return new RecordingLanguagesView(label, heard.Count > 1, heardLabel, LanguageNames.NameOf(MainCode(recording, heard)), SpanViews(spans));
    }

    // The tag of each line: its language in capitals, only when the recording is mixed and the line isn't in the main language.
    public static Func<RecordingSegment, string?> Tagger(Recording recording, IReadOnlyList<RecordingSegment> segments, RecordingLanguagesView? view)
    {
        if (view is not { Mixed: true })
        {
            return _ => null;
        }

        var main = MainCode(recording, Shares(segments));
        return segment => segment.Language is { Length: > 0 } language && language != main ? language.ToUpperInvariant() : null;
    }

    private static string MainCode(Recording recording, IReadOnlyList<Share> heard)
    {
        var code = CodeOf(recording.Language);
        if (code.Length > 0 && code != "und")
        {
            return code;
        }

        return heard.Count > 0 ? heard[0].Code : recording.Languages?.SelectMany(s => s.Codes).FirstOrDefault() ?? "";
    }

    // "en-US" and "EN" are both "en".
    private static string CodeOf(string? language)
    {
        var trimmed = (language ?? "").Trim();
        var cut = trimmed.IndexOfAny(['-', '_']);
        return (cut < 0 ? trimmed : trimmed[..cut]).ToLowerInvariant();
    }

    private sealed record Share(string Code, double Fraction, int Whole);

    // Languages of the lines, most words first (equal shares keep the order they first appear in). Lines without a language are left out.
    private static List<Share> Shares(IReadOnlyList<RecordingSegment> segments)
    {
        var words = new Dictionary<string, double>();
        foreach (var segment in segments)
        {
            if (segment.Language is { Length: > 0 } language)
            {
                words[language] = words.GetValueOrDefault(language) + SpeechLength.Exact([segment.Text]);
            }
        }

        var total = words.Values.Sum();
        var ordered = words.Select(p => (Code: p.Key, Fraction: total > 0 ? p.Value / total : 1.0 / words.Count)).OrderByDescending(p => p.Fraction).ToList();
        var percents = WholePercents(ordered.Select(p => p.Fraction).ToList());
        return ordered.Select((p, i) => new Share(p.Code, p.Fraction, percents[i])).ToList();
    }

    // Whole numbers that add up to 100 (largest remainder). A share under 1% stays 0 and is shown as "under 1%".
    private static List<int> WholePercents(IReadOnlyList<double> fractions)
    {
        var exact = fractions.Select(f => f * 100).ToList();
        var result = exact.Select(e => e < 1 ? 0 : (int)Math.Floor(e)).ToList();
        var left = 100 - result.Sum();
        foreach (var i in Enumerable.Range(0, exact.Count).Where(i => exact[i] >= 1).OrderByDescending(i => exact[i] - Math.Floor(exact[i])).Take(Math.Max(left, 0)))
        {
            result[i]++;
        }
        return result;
    }

    private static string PercentText(Share share) => share.Fraction * 100 < 1 ? "under 1%" : $"{share.Whole}%";

    private static List<LanguageSpanView> SpanViews(IReadOnlyList<RecordingLanguageSpan> spans)
        => spans.Select((span, i) => new LanguageSpanView(
            span.FromMs,
            RecordingLabels.Length(span.FromMs),
            SpanLabel(span, i > 0 ? spans[i - 1] : null),
            span.Codes.Count == 0 ? "Any" : string.Join(" + ", span.Codes.Select(c => c.ToUpperInvariant())))).ToList();

    // "English and Thai"; "English only" when a larger set came just before; "Any language" for an empty list.
    private static string SpanLabel(RecordingLanguageSpan span, RecordingLanguageSpan? previous)
    {
        if (span.Codes.Count == 0)
        {
            return "Any language";
        }

        return span.Codes.Count == 1 && previous?.Codes.Count > 1 ? $"{LanguageNames.NameOf(span.Codes[0])} only" : Join(span.Codes, " and ");
    }

    // "English", "English, Thai" for a list; "English and Thai" and "English, Thai and Korean" when the last is joined by `last`.
    private static string Join(IEnumerable<string> codes, string? last = null)
    {
        var names = codes.Select(LanguageNames.NameOf).ToList();
        if (names.Count == 0)
        {
            return "Any language";
        }

        return last == null || names.Count == 1 ? string.Join(", ", names) : $"{string.Join(", ", names[..^1])}{last}{names[^1]}";
    }
}
