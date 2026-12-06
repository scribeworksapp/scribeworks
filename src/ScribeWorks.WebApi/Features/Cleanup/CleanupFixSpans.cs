using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Text;

namespace ScribeWorks.WebApi.Features.Cleanup;

/// <summary>Maps the fixes stored with a clean segment onto the spans <see cref="WordDiff.Diff"/> takes. Pure.</summary>
public static class CleanupFixSpans
{
    /// <summary>One span per stored fix, in the order given: the same character offsets into the clean text, and the raw form it replaced.</summary>
    public static IReadOnlyList<FixSpan> From(IEnumerable<CleanSegmentFix> fixes) => [.. fixes.Select(f => new FixSpan(f.Start, f.End, f.HeardAs))];
}
