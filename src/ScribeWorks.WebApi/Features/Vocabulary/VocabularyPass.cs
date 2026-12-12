using System.Text;
using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Vocabulary;

// Applies heard-as -> write-as pairs to text in code (D12), after the model, including to lines kept raw. Whole word and case
// insensitive; a form of several words matches across single spaces; the longest form goes first; a form never matches inside
// a word (letters, digits and an apostrophe or hyphen between them count as the word; see WholeWordBoundary for scripts
// written without spaces). Spelling-only terms have no forms and
// are skipped. Fix offsets are into the returned text. A match that already reads as the write-as is left alone.
public static partial class VocabularyPass
{
    public static (string Text, IReadOnlyList<CleanSegmentFix> Fixes) Apply(string text, MergedVocabulary vocabulary)
    {
        var byForm = new Dictionary<string, MergedTerm>(StringComparer.Ordinal);
        foreach (var term in vocabulary.Terms)
        {
            foreach (var form in term.HeardAs.Where(f => !string.IsNullOrWhiteSpace(f)))
            {
                byForm.TryAdd(Normalise(form), term);
            }
        }
        if (byForm.Count == 0 || text.Length == 0)
        {
            return (text, []);
        }

        var pattern = string.Join('|', byForm.Keys
            .OrderByDescending(f => f.Length).ThenBy(f => f, StringComparer.Ordinal)
            .Select(f => WholeWordBoundary.Wrap(f, string.Join(@"\ ", f.Split(' ').Select(Regex.Escape)), hyphenRule: true)));
        var regex = new Regex(
            pattern,
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant,
            TimeSpan.FromSeconds(2));

        var output = new StringBuilder();
        var fixes = new List<CleanSegmentFix>();
        var last = 0;
        foreach (Match match in regex.Matches(text))
        {
            output.Append(text, last, match.Index - last);
            last = match.Index + match.Length;
            if (!byForm.TryGetValue(Normalise(match.Value), out var term) || match.Value == term.WriteAs)
            {
                output.Append(match.Value);
                continue;
            }
            var start = output.Length;
            output.Append(term.WriteAs);
            fixes.Add(new CleanSegmentFix(start, output.Length, term.TermId, match.Value.ToLowerInvariant(), term.WriteAs, term.List));
        }
        output.Append(text, last, text.Length - last);
        return (output.ToString(), fixes);
    }

    private static string Normalise(string form) => SpacesRegex().Replace(form.Trim(), " ").ToLowerInvariant();

    [GeneratedRegex(@"\s+")]
    private static partial Regex SpacesRegex();
}
