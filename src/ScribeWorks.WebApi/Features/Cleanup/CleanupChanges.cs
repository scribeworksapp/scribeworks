using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Text;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Cleanup;

// C-CL3: the word diff of every clean segment against its raw one. Pure.
public static class CleanupChanges
{
    private static readonly ChangesLegendView[] Legend =
    [
        new("same", "Unchanged"),
        new("removed", "Removed"),
        new("added", "Added or reworded"),
        new("vocab", "Fixed by your vocabulary"),
    ];

    public static ChangesView Build(IReadOnlyList<RecordingSegment> raw, IEnumerable<CleanSegment> clean)
    {
        var rawByIndex = raw.ToDictionary(s => s.Index);
        var segments = clean
            .Where(c => rawByIndex.ContainsKey(c.Index))
            .OrderBy(c => c.Index)
            .Select(c =>
            {
                var source = rawByIndex[c.Index];
                // A kept-raw segment holds the raw words (with the vocabulary applied), so it shows as unchanged.
                var tokens = c.KeptRaw
                    ? WordDiff.Diff(source.Text, source.Text, [])
                    : WordDiff.Diff(source.Text, c.Text, CleanupFixSpans.From(c.Fixes));
                return new ChangesSegmentView(c.Index, source.StartMs, CleanupLabels.Times(source.StartMs), [.. tokens.Select(t => new ChangeTokenView(t.Text, t.Kind.ToString().ToLowerInvariant(), t.HeardAs))]);
            })
            .ToList();
        return new ChangesView(segments, Legend);
    }
}
