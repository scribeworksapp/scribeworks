using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Tests.Corrections;

// What kind of mistake a correction fixed (C3). Pure: no host, no database.
[TestFixture]
public class CorrectionKindsTests
{
    private readonly CorrectionKinds _kinds = new();

    private CorrectionKind Clean(string raw, string? clean, string after) => _kinds.Classify(CorrectionView.Clean, raw, clean, after);

    private CorrectionKind Raw(string raw, string? clean, string after) => _kinds.Classify(CorrectionView.Raw, raw, clean, after);

    [Test]
    public void Classify_WhenRawAndCleanBothWrong_ShouldBeMisheard()
    {
        Clean("we met kate at the see", "We met Kate at the see.", "We met Kate at the sea.").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenNoCleanText_ShouldBeMisheard()
    {
        Clean("we met kate at the see", null, "we met kate at the sea").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenOnlyCleanWrong_ShouldBeCleanup()
    {
        Clean("we met Kate at the sea", "we met Kate at the see", "we met Kate at the sea").ShouldBe(CorrectionKind.Cleanup);
    }

    [Test]
    public void Classify_WhenOnlyCleanWrongAndCleanupDroppedFillers_ShouldBeCleanup()
    {
        Clean("um we met Kate at the sea", "We met Kate at the see.", "We met Kate at the sea.").ShouldBe(CorrectionKind.Cleanup);
    }

    [Test]
    public void Classify_WhenBothWrongAndCleanupDroppedFillers_ShouldBeMisheard()
    {
        Clean("um at the see", "At the see.", "At the sea.").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenCleanupBrokeAGoodWordAndPersonDeletesIt_ShouldBeCleanup()
    {
        // Clean-up put "really" in; the raw line never had it.
        Clean("we met Kate", "we really met Kate", "we met Kate").ShouldBe(CorrectionKind.Cleanup);
    }

    [Test]
    public void Classify_WhenPersonDeletesAWordTheSpeakerSaid_ShouldBeMisheard()
    {
        Clean("we really met Kate", "we really met Kate", "we met Kate").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenOnlyCapitalsDiffer_ShouldBeFormatting()
    {
        Clean("we met kate", "we met kate", "We met Kate").ShouldBe(CorrectionKind.Formatting);
    }

    [Test]
    public void Classify_WhenOnlyPunctuationDiffers_ShouldBeFormatting()
    {
        Clean("we met kate", "we met kate", "we met kate.").ShouldBe(CorrectionKind.Formatting);
    }

    [Test]
    public void Classify_WhenOnlySpacingDiffers_ShouldBeFormatting()
    {
        Clean("we met kate", "we met kate", "we  met   kate").ShouldBe(CorrectionKind.Formatting);
    }

    [Test]
    public void Classify_WhenRawViewAndOnlyCapitalsDiffer_ShouldBeFormatting()
    {
        Raw("um we met kate", "We met Kate.", "um we met Kate").ShouldBe(CorrectionKind.Formatting);
    }

    [Test]
    public void Classify_WhenRawViewAndAVocabularyFixHadMendedTheCleanLine_ShouldBeMisheard()
    {
        Raw("ran cube control", "ran kubectl", "ran kubectl").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenRawViewAndWordWrongOnlyInClean_ShouldNeverBeCleanup()
    {
        Raw("the sea", "the see", "the sea").ShouldBe(CorrectionKind.Formatting);
        Raw("the see", "the see", "the sea").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenMostWordsChanged_ShouldBeRewrite()
    {
        Clean("the cat sat on the mat today", "the cat sat on the mat today", "a dog lay under that rug today").ShouldBe(CorrectionKind.Rewrite);
    }

    [Test]
    public void Classify_WhenJustOverHalfTheWordsChanged_ShouldBeRewrite()
    {
        Clean("a b c d e", "a b c d e", "a b x y z").ShouldBe(CorrectionKind.Rewrite);
    }

    [Test]
    public void Classify_WhenExactlyHalfTheWordsChanged_ShouldNotBeRewrite()
    {
        Clean("a b c d e f g h", "a b c d e f g h", "a b c d w x y z").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenFewerWordsChangedThanTheMinimum_ShouldNotBeRewrite()
    {
        Clean("ran cube control", "ran cube control", "ran kubectl").ShouldBe(CorrectionKind.Misheard);
        Clean("see", "see", "sea").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenEmpty_ShouldBeRemoved()
    {
        Clean("hello there", "Hello there.", "").ShouldBe(CorrectionKind.Removed);
        Raw("hello there", null, "").ShouldBe(CorrectionKind.Removed);
    }

    [Test]
    public void Classify_WhenThai_ShouldCountCharacters()
    {
        // One character of a long Thai line changed: a heard word put right, not a rewrite, though it is a single "word".
        Clean("สวัสดีครับวันนี้อากาศดีมาก", null, "สวัสดีครับวันนี้อากาศดีมาด").ShouldBe(CorrectionKind.Misheard);
        Clean("สวัสดีครับวันนี้อากาศดีมาก", null, "ขอบคุณค่ะพรุ่งนี้เจอกัน").ShouldBe(CorrectionKind.Rewrite);
    }
}
