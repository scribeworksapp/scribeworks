using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// D19: a correction is made on the line a person sees, and the same words are found in the other line.
public static class CleanMatch
{
    // Null means the clean words could not be matched, so the whole line becomes the new text.
    public static CleanMatchResult? Apply(string raw, string clean, IReadOnlyList<CleanSegmentFix> fixes, CorrectionView view, string oldText, string newText)
    {
#pragma warning disable S1135
        // TODO: find the changed words in the other line; until then no correction matches.
#pragma warning restore S1135
        return null;
    }
}
