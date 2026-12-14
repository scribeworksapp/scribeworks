using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Cleanup.Text;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// Decides what kind of mistake a correction fixed. Pure: it only compares the words before and after.
// Words compare the way the Changes view compares them (case and punctuation ignored, Thai and other spaceless scripts by character).
[RegisterPerRequest(For = typeof(ICorrectionKinds))]
public sealed class CorrectionKinds : ICorrectionKinds
{
    // A change is a rewrite when more than this share of the line's words is different. Needs trying on real corrections.
    public const double RewriteShare = 0.5;

    private static readonly IReadOnlyList<FixSpan> NoFixes = [];

    public CorrectionKind Classify(string rawBefore, string? cleanBefore, string after)
    {
        if (string.IsNullOrWhiteSpace(after))
        {
            return CorrectionKind.Removed;
        }
        // The person edits the line they see: the cleaned one when there is one.
        var shown = cleanBefore ?? rawBefore;
        var alignment = WordDiff.Align(shown, after, NoFixes);
        if (SameWords(alignment))
        {
            return CorrectionKind.Formatting;
        }
        var longest = Math.Max(alignment.RawStarts.Count, alignment.ItemStarts.Count);
        var changed = longest - alignment.Matches.Count;
        if (changed > longest * RewriteShare)
        {
            return CorrectionKind.Rewrite;
        }
        var rawWasRight = cleanBefore is not null && SameWords(WordDiff.Align(rawBefore, after, NoFixes));
        return rawWasRight ? CorrectionKind.Cleanup : CorrectionKind.Misheard;
    }

    public bool IsWordSwap(CorrectionKind kind) => kind is CorrectionKind.Misheard or CorrectionKind.Cleanup;

    private static bool SameWords(WordAlignment alignment) =>
        alignment.RawStarts.Count == alignment.ItemStarts.Count && alignment.Matches.Count == alignment.RawStarts.Count;
}
