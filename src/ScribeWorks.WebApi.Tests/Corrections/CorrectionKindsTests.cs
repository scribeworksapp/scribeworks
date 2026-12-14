using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Tests.Corrections;

// What kind of mistake a correction fixed (C3). Pure: no host, no database.
[TestFixture]
public class CorrectionKindsTests
{
    private readonly CorrectionKinds _kinds = new();

    [Test]
    public void Classify_WhenRawAndCleanBothWrong_ShouldBeMisheard()
    {
        _kinds.Classify("we met kate at the sea", "We met Kate at the sea.", "We met Kate at the see.").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenNoCleanText_ShouldBeMisheard()
    {
        _kinds.Classify("we met kate at the sea", null, "we met kate at the see").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenOnlyCleanWrong_ShouldBeCleanup()
    {
        _kinds.Classify("we met Kate at the sea", "we met Kate at the see", "we met Kate at the sea").ShouldBe(CorrectionKind.Cleanup);
    }

    [Test]
    public void Classify_WhenOnlyCaseOrPunctuation_ShouldBeFormatting()
    {
        _kinds.Classify("we met kate", "we met kate", "We met Kate.").ShouldBe(CorrectionKind.Formatting);
    }

    [Test]
    public void Classify_WhenMostWordsChanged_ShouldBeRewrite()
    {
        _kinds.Classify("the cat sat on the mat today", "the cat sat on the mat today", "a dog lay under that rug today").ShouldBe(CorrectionKind.Rewrite);
    }

    [Test]
    public void Classify_WhenHalfTheWordsChanged_ShouldNotBeRewrite()
    {
        _kinds.Classify("one two three four", "one two three four", "one two five six").ShouldBe(CorrectionKind.Misheard);
    }

    [Test]
    public void Classify_WhenEmpty_ShouldBeRemoved()
    {
        _kinds.Classify("hello there", "Hello there.", "").ShouldBe(CorrectionKind.Removed);
        _kinds.Classify("hello there", null, "  ").ShouldBe(CorrectionKind.Removed);
    }

    [Test]
    public void Classify_WhenThai_ShouldCountCharacters()
    {
        // One character of a long Thai line changed: a heard word put right, not a rewrite, though it is a single "word".
        _kinds.Classify("สวัสดีครับวันนี้อากาศดีมาก", null, "สวัสดีครับวันนี้อากาศดีมาด").ShouldBe(CorrectionKind.Misheard);
        _kinds.Classify("สวัสดีครับวันนี้อากาศดีมาก", null, "ขอบคุณค่ะพรุ่งนี้เจอกัน").ShouldBe(CorrectionKind.Rewrite);
    }
}
