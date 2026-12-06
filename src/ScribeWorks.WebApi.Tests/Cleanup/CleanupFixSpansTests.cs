using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Text;

namespace ScribeWorks.WebApi.Tests.Cleanup;

public class CleanupFixSpansTests
{
    [Test]
    public void CleanupFixSpans_ShouldMapOffsetsAndHeardAs()
    {
        var fixes = new[]
        {
            new CleanSegmentFix(18, 25, Guid.NewGuid(), "cube control", "kubectl", "mine"),
            new CleanSegmentFix(33, 40, Guid.NewGuid(), "halyard", "Halyard", "server"),
        };

        var spans = CleanupFixSpans.From(fixes);

        spans.ShouldBe([new FixSpan(18, 25, "cube control"), new FixSpan(33, 40, "halyard")]);
    }

    [Test]
    public void CleanupFixSpans_WhenThereAreNoFixes_ShouldBeEmpty()
    {
        CleanupFixSpans.From([]).ShouldBeEmpty();
    }

    [Test]
    public void CleanupFixSpans_ShouldFeedWordDiffFromAStoredFix()
    {
        var spans = CleanupFixSpans.From([new CleanSegmentFix(8, 15, Guid.NewGuid(), "cube control", "kubectl", "mine")]);

        var tokens = WordDiff.Diff("we run cube control now", "We run kubectl now", spans);

        tokens.ShouldContain(new DiffToken("kubectl", DiffKind.Vocab, "cube control"));
    }
}
