using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Cleanup.Text;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// Decides what kind of mistake a correction fixed. Pure: it only compares the words before and after.
// Words compare the way the Changes view compares them (case and punctuation ignored, Thai and other spaceless scripts by character).
[RegisterPerRequest(For = typeof(ICorrectionKinds))]
public sealed class CorrectionKinds : ICorrectionKinds
{
    // A change is a rewrite when more than this share of the longer side (the line before or after) is different. Needs trying on real corrections.
    public const double RewriteShare = 0.5;

    // And when at least this many words are different, so a one-word or two-word fix is never a rewrite. Needs trying on real corrections.
    public const int RewriteMinWords = 3;

    private static readonly IReadOnlyList<FixSpan> NoFixes = [];

    public CorrectionKind Classify(CorrectionView view, string rawBeforeLine, string? cleanBeforeLine, string afterLine)
    {
        if (string.IsNullOrEmpty(afterLine))
        {
            return CorrectionKind.Removed;
        }
        // The person edits the line they see: the raw one in the Raw view, the cleaned one (when there is one) otherwise.
        var cleanEdit = view == CorrectionView.Clean && cleanBeforeLine is not null;
        var before = cleanEdit ? cleanBeforeLine! : rawBeforeLine;
        var shown = WordDiff.Align(before, afterLine, NoFixes);
        if (shown.RawStarts.Count == shown.ItemStarts.Count && shown.Matches.Count == shown.RawStarts.Count)
        {
            return CorrectionKind.Formatting;
        }
        var longest = Math.Max(shown.RawStarts.Count, shown.ItemStarts.Count);
        var changed = longest - shown.Matches.Count;
        if (changed >= RewriteMinWords && changed > longest * RewriteShare)
        {
            return CorrectionKind.Rewrite;
        }
        return cleanEdit && ClassifyAsCleanup(rawBeforeLine, cleanBeforeLine!, afterLine, shown)
            ? CorrectionKind.Cleanup
            : CorrectionKind.Misheard;
    }

    public bool IsWordSwap(CorrectionKind kind) => kind is CorrectionKind.Misheard or CorrectionKind.Cleanup;

    // Judges only the words the person changed. Words they added must already be in the raw line (clean-up lost them); words they
    // deleted must not be in the raw line (clean-up put them there). Words are compared by where they start in the clean or new line.
    private static bool ClassifyAsCleanup(string raw, string clean, string after, WordAlignment shown)
    {
        var addedStarts = shown.ItemStarts.Where((_, i) => shown.Matches.All(m => m.Item != i)).ToList();
        if (addedStarts.Count > 0)
        {
            var inRaw = WordDiff.Align(raw, after, NoFixes);
            var heardStarts = inRaw.Matches.Select(m => inRaw.ItemStarts[m.Item]).ToHashSet();
            return addedStarts.All(heardStarts.Contains);
        }
        var removedStarts = shown.RawStarts.Where((_, i) => shown.Matches.All(m => m.Raw != i)).ToList();
        var cleanVsRaw = WordDiff.Align(raw, clean, NoFixes);
        var heardInClean = cleanVsRaw.Matches.Select(m => cleanVsRaw.ItemStarts[m.Item]).ToHashSet();
        return removedStarts.Count > 0 && removedStarts.All(s => !heardInClean.Contains(s));
    }
}
