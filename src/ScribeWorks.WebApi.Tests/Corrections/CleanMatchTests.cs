using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Corrections;

namespace ScribeWorks.WebApi.Tests.Corrections;

// D19: find the same words in the other stored line. Pure: no host, no database.
[TestFixture]
public class CleanMatchTests
{
    private static readonly IReadOnlyList<CleanSegmentFix> NoFixes = [];

    private static CleanSegmentFix Fix(int start, int end, string heardAs, string writeAs)
        => new(start, end, Guid.NewGuid(), heardAs, writeAs, "mine");

    [Test]
    public void Apply_WhenOneWordChangedInClean_ShouldChangeSameWordInRaw()
    {
        var result = CleanMatch.Apply("we met kate in paris", "We met Kate in Paris", NoFixes, CorrectionView.Clean, "We met Kate in Paris", "We met Cate in Paris");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("we met Cate in paris");
        result.NewClean.ShouldBe("We met Cate in Paris");
        result.RawSpan.ShouldBe(new CorrectionSpan(7, "kate", "Cate"));
        result.CleanSpan.ShouldBe(new CorrectionSpan(7, "Kate", "Cate"));
    }

    [Test]
    public void Apply_WhenEditedInRaw_ShouldChangeClean()
    {
        var result = CleanMatch.Apply("we met kate in paris", "We met Kate in Paris.", NoFixes, CorrectionView.Raw, "we met kate in paris", "we met Cate in paris");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("we met Cate in paris");
        result.NewClean.ShouldBe("We met Cate in Paris.");
        result.RawSpan.ShouldBe(new CorrectionSpan(7, "kate", "Cate"));
        result.CleanSpan.ShouldBe(new CorrectionSpan(7, "Kate", "Cate"));
    }

    [Test]
    public void Apply_WhenTwoSeparateEdits_ShouldApplyBoth()
    {
        var result = CleanMatch.Apply("i met kate in paris today", "I met Kate in Paris today", NoFixes, CorrectionView.Clean, "I met Kate in Paris today", "I met Cate in Rome today");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("i met Cate in Rome today");
        result.NewClean.ShouldBe("I met Cate in Rome today");
        result.RawSpan.ShouldBe(new CorrectionSpan(6, "kate in paris", "Cate in Rome"));
    }

    [Test]
    public void Apply_WhenEdgeUnmatched_ShouldReturnNull()
    {
        // "now" is a word clean-up added; nothing in the raw line stands for it.
        CleanMatch.Apply("i met kate", "I met Kate now", NoFixes, CorrectionView.Clean, "I met Kate now", "I met Kate then").ShouldBeNull();
    }

    [Test]
    public void Apply_WhenEditInsideFix_ShouldDropFixAndShiftLater()
    {
        var fixes = new[] { Fix(7, 12, "dewey", "Dewey"), Fix(16, 20, "acme", "Acme") };

        var result = CleanMatch.Apply("we met dewey at acme today", "We met Dewey at Acme today", fixes, CorrectionView.Clean, "We met Dewey at Acme today", "We met Dewi at Acme today");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("we met Dewi at acme today");
        result.NewClean.ShouldBe("We met Dewi at Acme today");
        result.NewFixes.Count.ShouldBe(1);
        result.NewFixes[0].WriteAs.ShouldBe("Acme");
        (result.NewFixes[0].Start, result.NewFixes[0].End).ShouldBe((15, 19));
    }

    [Test]
    public void Apply_WhenNoCleanText_ShouldChangeRawOnly()
    {
        var result = CleanMatch.Apply("we met kate", null, NoFixes, CorrectionView.Raw, "we met kate", "we met Cate");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("we met Cate");
        result.NewClean.ShouldBeNull();
        result.CleanSpan.ShouldBeNull();
        result.RawSpan.ShouldBe(new CorrectionSpan(7, "kate", "Cate"));
    }

    [Test]
    public void Apply_WhenThai_ShouldMatchByCharacter()
    {
        var result = CleanMatch.Apply("เอ่อ ฉันไปตลาด", "ฉันไปตลาด", NoFixes, CorrectionView.Clean, "ฉันไปตลาด", "ฉันไปตลอด");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("เอ่อ ฉันไปตลอด");
        result.NewClean.ShouldBe("ฉันไปตลอด");
        result.CleanSpan.ShouldBe(new CorrectionSpan(7, "า", "อ"));
    }

    [Test]
    public void Apply_WhenFillerWordsRemovedByCleanup_ShouldStillMatch()
    {
        const string raw = "so um I think the cat sat";
        const string clean = "I think the cat sat";

        var last = CleanMatch.Apply(raw, clean, NoFixes, CorrectionView.Clean, clean, "I think the dog sat");
        var first = CleanMatch.Apply(raw, clean, NoFixes, CorrectionView.Clean, clean, "We think the cat sat");

        last.ShouldNotBeNull();
        last.NewRaw.ShouldBe("so um I think the dog sat");
        first.ShouldNotBeNull();
        first.NewRaw.ShouldBe("so um We think the cat sat");
    }

    [Test]
    public void Apply_WhenWordAddedAndRemoved_ShouldMatchBothInTheOtherLine()
    {
        var added = CleanMatch.Apply("we met kate in paris", "We met Kate in Paris", NoFixes, CorrectionView.Clean, "We met Kate in Paris", "We met Kate in lovely Paris");
        var removed = CleanMatch.Apply("we met kate in paris", "We met Kate in Paris", NoFixes, CorrectionView.Clean, "We met Kate in Paris", "We met in Paris");

        added.ShouldNotBeNull();
        added.NewRaw.ShouldBe("we met kate in lovely paris");
        removed.ShouldNotBeNull();
        removed.NewRaw.ShouldBe("we met in paris");
    }
}
