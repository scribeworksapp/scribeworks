using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Vocabulary;

namespace ScribeWorks.WebApi.Tests.Cleanup.RealModel;

/// <summary>A vocabulary term of a test transcript: the spelling and the forms the speech model is said to hear.</summary>
public sealed record TermSpec(string WriteAs, params string[] HeardAs);

/// <summary>
/// A transcript for the opt-in real-model clean-up tests. Source lines mark each vocabulary word as {Spelling|as heard}: the raw
/// segment carries the heard form, the expected segment the spelling. Fillers and punctuation are left in the raw text and are
/// not part of the expectation, because the Measure looks at vocabulary only. Every name in them is made up.
/// </summary>
public sealed partial record CleanupTestTranscript(
    string Title,
    string Language,
    IReadOnlyList<SegmentInput> Segments,
    IReadOnlyList<string> ExpectedSegments,
    IReadOnlyList<TermSpec> Terms)
{
    public string ExpectedText => string.Join('\n', ExpectedSegments);

    public IEnumerable<string> TermSpellings => Terms.Select(t => t.WriteAs);

    public long DurationMs => Segments[^1].EndMs;

    public MergedVocabulary Vocabulary
    {
        get
        {
            var terms = Terms
                .Select(t => new MergedTerm(Guid.NewGuid(), t.WriteAs, [.. t.HeardAs.Select(h => h.ToLowerInvariant())], "mine", false, null))
                .ToList();
            return new MergedVocabulary(terms, VocabularyResolver.StampOf(terms));
        }
    }

    // Lines are "{a|b}" marked source text, one segment each; a segment lasts stepMs.
    public static CleanupTestTranscript Build(string title, string language, int stepMs, IEnumerable<string> lines, params TermSpec[] terms)
    {
        var raw = new List<SegmentInput>();
        var expected = new List<string>();
        foreach (var line in lines)
        {
            var start = raw.Count * stepMs;
            raw.Add(new SegmentInput(start, start + stepMs, Mark().Replace(line, m => m.Groups[2].Value)));
            expected.Add(Mark().Replace(line, m => m.Groups[1].Value));
        }

        return new CleanupTestTranscript(title, language, raw, expected, terms);
    }

    [GeneratedRegex(@"\{([^|}]+)\|([^}]+)\}")]
    private static partial Regex Mark();
}
