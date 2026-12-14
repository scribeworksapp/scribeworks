using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Data;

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
        RoundTrips("we met kate in paris", "We met Kate in Paris", result);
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
        RoundTrips("we met kate in paris", "We met Kate in Paris.", result);
    }

    [Test]
    public void Apply_WhenTwoSeparateEdits_ShouldApplyBoth()
    {
        var result = CleanMatch.Apply("i met kate in paris today", "I met Kate in Paris today", NoFixes, CorrectionView.Clean, "I met Kate in Paris today", "I met Cate in Rome today");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("i met Cate in Rome today");
        RoundTrips("i met kate in paris today", "I met Kate in Paris today", result);
        result.NewClean.ShouldBe("I met Cate in Rome today");
        result.RawSpan.ShouldBe(new CorrectionSpan(6, "kate in paris", "Cate in Rome"));
    }

    [Test]
    public void Apply_WhenEdgeUnmatched_ShouldWidenToTheNearestMatchedWords()
    {
        // Clean-up turned "twenty five" into "52"; the person fixes it. The fillers stay in the raw line.
        const string raw = "So, um, I have twenty five cats.";
        const string clean = "I have 52 cats.";

        var result = CleanMatch.Apply(raw, clean, NoFixes, CorrectionView.Clean, clean, "I have 25 cats.");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("So, um, I have 25 cats.");
        result.NewClean.ShouldBe("I have 25 cats.");
        RoundTrips(raw, clean, result);
    }

    [Test]
    public void Apply_WhenRawFillerChangedOrRemoved_ShouldLeaveCleanUnchanged()
    {
        const string raw = "so um I think so";
        const string clean = "I think so";

        var changed = CleanMatch.Apply(raw, clean, NoFixes, CorrectionView.Raw, raw, "so uh I think so");
        var removed = CleanMatch.Apply(raw, clean, NoFixes, CorrectionView.Raw, raw, "so I think so");

        changed.ShouldNotBeNull();
        changed.NewRaw.ShouldBe("so uh I think so");
        changed.NewClean.ShouldBe(clean);
        removed.ShouldNotBeNull();
        removed.NewRaw.ShouldBe("so I think so");
        removed.NewClean.ShouldBe(clean);
        RoundTrips(raw, clean, changed);
        RoundTrips(raw, clean, removed);
    }

    [Test]
    public void Apply_WhenWordCleanupAddedChanged_ShouldChangeCleanOnly()
    {
        var result = CleanMatch.Apply("i met kate", "I met Kate now", NoFixes, CorrectionView.Clean, "I met Kate now", "I met Kate then");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("i met kate");
        result.NewClean.ShouldBe("I met Kate then");
        result.RawSpan.ShouldBe(new CorrectionSpan(10, string.Empty, string.Empty));
        RoundTrips("i met kate", "I met Kate now", result);
    }

    [Test]
    public void Apply_WhenFixWordsNotInRaw_ShouldReturnNull()
    {
        var fixes = new[] { Fix(7, 12, "dewey", "Dewey") };

        CleanMatch.Apply("we met dooey today", "We met Dewey today", fixes, CorrectionView.Clean, "We met Dewey today", "We met Dewi today").ShouldBeNull();
    }

    [Test]
    public void Apply_WhenOnlyStandalonePunctuationChangedInClean_ShouldLeaveRawUnchanged()
    {
        const string raw = "so um I think it's fine";
        const string clean = "I think it's - fine";

        var result = CleanMatch.Apply(raw, clean, NoFixes, CorrectionView.Clean, clean, "I think it's fine");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe(raw);
        result.NewClean.ShouldBe("I think it's fine");
        result.RawSpan.Before.ShouldBe(result.RawSpan.After);
        RoundTrips(raw, clean, result);
    }

    [Test]
    public void Apply_WhenOnlyWhitespaceChanged_ShouldThrow()
    {
        Should.Throw<ArgumentException>(() => CleanMatch.Apply("so um I think so", "I think so", NoFixes, CorrectionView.Clean, "I think so", "I think  so"));
    }

    [Test]
    public void Apply_WhenTextUnchanged_ShouldThrow()
    {
        Should.Throw<ArgumentException>(() => CleanMatch.Apply("so um I think so", "I think so", NoFixes, CorrectionView.Clean, "I think so", "I think so"));
    }

    [Test]
    public void Apply_WhenNewTextEmpty_ShouldThrow()
    {
        Should.Throw<ArgumentException>(() => CleanMatch.Apply("so um", "so", NoFixes, CorrectionView.Clean, "so", " "));
    }

    [Test]
    public void Apply_WhenOldTextIsNotTheEditedLine_ShouldThrow()
    {
        Should.Throw<ArgumentException>(() => CleanMatch.Apply("we met kate", "We met Kate", NoFixes, CorrectionView.Clean, "We met Cate", "We met Rate"));
    }

    [Test]
    public void Apply_WhenRawWordChanged_ShouldKeepTheCleanWordsPunctuationAndCapital()
    {
        var place = CleanMatch.Apply("we flew to paris", "We flew to Paris.", NoFixes, CorrectionView.Raw, "we flew to paris", "we flew to rome");
        var start = CleanMatch.Apply("we flew to paris", "We flew to Paris.", NoFixes, CorrectionView.Raw, "we flew to paris", "they flew to paris");

        place.ShouldNotBeNull();
        place.NewClean.ShouldBe("We flew to Rome.");
        start.ShouldNotBeNull();
        start.NewClean.ShouldBe("They flew to Paris.");
        RoundTrips("we flew to paris", "We flew to Paris.", place);
        RoundTrips("we flew to paris", "We flew to Paris.", start);
    }

    [Test]
    public void Apply_WhenWordRepeatedInRaw_ShouldUseTheCopyTheAlignmentMatched()
    {
        const string raw = "the the cat";
        const string clean = "The cat";

        var result = CleanMatch.Apply(raw, clean, NoFixes, CorrectionView.Clean, clean, "A cat");
        var stutter = CleanMatch.Apply("I I think so.", "I think so.", NoFixes, CorrectionView.Raw, "I I think so.", "I think so.");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("a the cat");
        RoundTrips(raw, clean, result);
        stutter.ShouldNotBeNull();
        stutter.NewClean.ShouldBe("I think so.");
        RoundTrips("I I think so.", "I think so.", stutter);
    }

    [Test]
    public void Apply_WhenRawHeardAsEdited_ShouldDropFixAndShiftLater()
    {
        var fixes = new[] { Fix(7, 12, "dewey", "Dewey"), Fix(16, 20, "acme", "Acme") };
        const string raw = "we met dewey at acme today";
        const string clean = "We met Dewey at Acme today";

        var shorter = CleanMatch.Apply(raw, clean, fixes, CorrectionView.Raw, raw, "we met dewi at acme today");
        var longer = CleanMatch.Apply(raw, clean, fixes, CorrectionView.Raw, raw, "we met dewy hunter at acme today");

        shorter.ShouldNotBeNull();
        shorter.NewClean.ShouldBe("We met Dewi at Acme today");
        (shorter.NewFixes.Single().Start, shorter.NewFixes.Single().End).ShouldBe((15, 19));
        longer.ShouldNotBeNull();
        longer.NewClean.ShouldBe("We met dewy hunter at Acme today");
        (longer.NewFixes.Single().Start, longer.NewFixes.Single().End).ShouldBe((22, 26));
        RoundTrips(raw, clean, shorter);
        RoundTrips(raw, clean, longer);
    }

    [Test]
    public void Apply_WhenOneWordOfAMultiWordFixEdited_ShouldReplaceTheWholeFix()
    {
        var fixes = new[] { Fix(11, 19, "new york", "New York") };
        const string raw = "we flew to new york today";
        const string clean = "We flew to New York today";

        var result = CleanMatch.Apply(raw, clean, fixes, CorrectionView.Raw, raw, "we flew to new yolk today");

        result.ShouldNotBeNull();
        result.NewClean.ShouldBe("We flew to New Yolk today");
        result.NewFixes.ShouldBeEmpty();
        RoundTrips(raw, clean, result);
    }

    [Test]
    public void Apply_WhenWordChanged_ShouldCarryCaseByWhichLineWasEdited()
    {
        var huey = CleanMatch.Apply("we met dewey today", "We met Dewey today", NoFixes, CorrectionView.Raw, "we met dewey today", "we met huey today");
        var lower = CleanMatch.Apply("we met kate", "We met Kate", NoFixes, CorrectionView.Clean, "We met Kate", "We met kate");
        var changedCase = CleanMatch.Apply("we met kate", "We met Kate", NoFixes, CorrectionView.Raw, "we met kate", "we met cate");
        var sentenceStart = CleanMatch.Apply("so um we met", "We met", NoFixes, CorrectionView.Clean, "We met", "They met");
        var afterStop = CleanMatch.Apply("we met. then we went", "We met. Then we went", NoFixes, CorrectionView.Clean, "We met. Then we went", "We met. Later we went");

        huey.ShouldNotBeNull();
        huey.NewClean.ShouldBe("We met Huey today");
        lower.ShouldNotBeNull();
        lower.NewRaw.ShouldBe("we met kate");
        changedCase.ShouldNotBeNull();
        changedCase.NewClean.ShouldBe("We met Cate");
        sentenceStart.ShouldNotBeNull();
        sentenceStart.NewRaw.ShouldBe("so um they met");
        afterStop.ShouldNotBeNull();
        afterStop.NewRaw.ShouldBe("we met. later we went");
        RoundTrips("we met dewey today", "We met Dewey today", huey);
        RoundTrips("so um we met", "We met", sentenceStart);
        RoundTrips("we met. then we went", "We met. Then we went", afterStop);
    }

    [Test]
    public void Apply_WhenOnlyAttachedPunctuationChanged_ShouldLeaveOtherLineUnchanged()
    {
        var so = CleanMatch.Apply("so um I think so", "I think so", NoFixes, CorrectionView.Clean, "I think so", "I think so.");
        var fine = CleanMatch.Apply("it is fine", "It is fine.", NoFixes, CorrectionView.Clean, "It is fine.", "It is fine?");
        var yes = CleanMatch.Apply("yes I do", "Yes, I do", NoFixes, CorrectionView.Clean, "Yes, I do", "Yes I do");
        var capital = CleanMatch.Apply("we flew to paris", "We flew to Paris.", NoFixes, CorrectionView.Raw, "we flew to paris", "we flew to Paris");
        var stop = CleanMatch.Apply("we met kate", "We met Kate.", NoFixes, CorrectionView.Raw, "we met kate", "we met kate.");

        so.ShouldNotBeNull();
        so.NewRaw.ShouldBe("so um I think so");
        fine.ShouldNotBeNull();
        fine.NewRaw.ShouldBe("it is fine");
        yes.ShouldNotBeNull();
        yes.NewRaw.ShouldBe("yes I do");
        capital.ShouldNotBeNull();
        capital.NewClean.ShouldBe("We flew to Paris.");
        stop.ShouldNotBeNull();
        stop.NewClean.ShouldBe("We met Kate.");
        so.RawSpan.Before.ShouldBe(string.Empty);
        capital.CleanSpan!.Value.Before.ShouldBe(string.Empty);
        RoundTrips("so um I think so", "I think so", so);
        RoundTrips("it is fine", "It is fine.", fine);
        RoundTrips("yes I do", "Yes, I do", yes);
        RoundTrips("we flew to paris", "We flew to Paris.", capital);
        RoundTrips("we met kate", "We met Kate.", stop);
    }

    [Test]
    public void Apply_WhenPunctuationInsertedAtAWidenedAnchor_ShouldNotReturnNull()
    {
        const string raw = "i saw twenty five large cats";
        const string clean = "I saw 25 big cats";

        var result = CleanMatch.Apply(raw, clean, NoFixes, CorrectionView.Clean, clean, "I saw 35 big - cats");

        result.ShouldNotBeNull();
        result.NewClean.ShouldBe("I saw 35 big - cats");
        RoundTrips(raw, clean, result);
    }

    [Test]
    public void Apply_WhenWordInsertedInClean_ShouldKeepRawFillers()
    {
        var start = CleanMatch.Apply("So, um, I think so.", "I think so.", NoFixes, CorrectionView.Clean, "I think so.", "Yes I think so.");
        var middle = CleanMatch.Apply("i think um the cat sat", "I think the cat sat", NoFixes, CorrectionView.Clean, "I think the cat sat", "I think that the cat sat");
        var end = CleanMatch.Apply("so um I think so", "I think so", NoFixes, CorrectionView.Clean, "I think so", "I think so too");

        start.ShouldNotBeNull();
        start.NewRaw.ShouldBe("So, um, Yes I think so.");
        middle.ShouldNotBeNull();
        middle.NewRaw.ShouldBe("i think um that the cat sat");
        end.ShouldNotBeNull();
        end.NewRaw.ShouldBe("so um I think so too");
        RoundTrips("So, um, I think so.", "I think so.", start);
        RoundTrips("i think um the cat sat", "I think the cat sat", middle);
        RoundTrips("so um I think so", "I think so", end);
    }

    [Test]
    public void Apply_WhenWordInsertedInRaw_ShouldKeepWordsCleanupAdded()
    {
        var result = CleanMatch.Apply("we met kate", "We met Kate now", NoFixes, CorrectionView.Raw, "we met kate", "we met kate then");

        result.ShouldNotBeNull();
        result.NewClean.ShouldBe("We met Kate then now");
        RoundTrips("we met kate", "We met Kate now", result);
    }

    // C1: a row written from the result must undo back to the old raw line, and the clean span back to the old clean line.
    private static void RoundTrips(string raw, string clean, CleanMatchResult result)
    {
        var row = new TranscriptCorrection
        {
            Id = Guid.NewGuid(),
            CharStart = result.RawSpan.Start,
            RawBefore = result.RawSpan.Before,
            RawAfter = result.RawSpan.After,
            State = CorrectionState.Applied,
            Kind = CorrectionKind.Misheard,
        };
        TranscriptHistory.Rebuild(result.NewRaw, [row]).ShouldBe(raw);
        var span = result.CleanSpan!.Value;
        (result.NewClean![..span.Start] + span.Before + result.NewClean[(span.Start + span.After.Length)..]).ShouldBe(clean);
    }

    [Test]
    public void Apply_WhenEditInsideFix_ShouldDropFixAndShiftLater()
    {
        var fixes = new[] { Fix(7, 12, "dewey", "Dewey"), Fix(16, 20, "acme", "Acme") };

        var result = CleanMatch.Apply("we met dewey at acme today", "We met Dewey at Acme today", fixes, CorrectionView.Clean, "We met Dewey at Acme today", "We met Dewi at Acme today");

        result.ShouldNotBeNull();
        result.NewRaw.ShouldBe("we met Dewi at acme today");
        RoundTrips("we met dewey at acme today", "We met Dewey at Acme today", result);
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
        RoundTrips("เอ่อ ฉันไปตลาด", "ฉันไปตลาด", result);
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
        RoundTrips(raw, clean, last);
        RoundTrips(raw, clean, first);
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
        RoundTrips("we met kate in paris", "We met Kate in Paris", added);
        RoundTrips("we met kate in paris", "We met Kate in Paris", removed);
    }
}
