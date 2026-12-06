using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace ScribeWorks.WebApi.Tests.Cleanup.Engine;

[TestFixture]
public class MeaningGuardTests
{
    [Test]
    public void MeaningGuard_WhenPolishedRewordsButKeepsContentWords_ShouldKeep()
    {
        var raw = "so um the the team will ship the new billing page on friday and then we will watch the errors";
        var clean = "The team will ship the new billing page on Friday, and we will then watch for errors.";

        MeaningGuard.Keep(raw, clean, CleanupMode.Polished).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenCleanSaysSomethingElse_ShouldRejectInEveryMode()
    {
        var raw = "the budget is twelve thousand dollars";
        var clean = "Lunch will be served at noon.";

        new[] { CleanupMode.Verbatim, CleanupMode.Light, CleanupMode.Polished }
            .Select(m => MeaningGuard.Keep(raw, clean, m)).ShouldBe([false, false, false]);
    }

    [Test]
    public void MeaningGuard_WhenOnlyFillersAreRemoved_ShouldKeepInLight()
    {
        MeaningGuard.Keep("um uh so like we ship it", "We ship it.", CleanupMode.Light).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenRawHasOnlyFillers_ShouldKeep()
    {
        MeaningGuard.Keep("um", "", CleanupMode.Verbatim).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenVerbatimDropsTooMuch_ShouldRejectWhereLightWouldKeep()
    {
        var raw = "one two three four five six seven eight nine ten";
        var clean = "one two three four five six seven eight";

        MeaningGuard.Keep(raw, clean, CleanupMode.Verbatim).ShouldBeFalse();
        MeaningGuard.Keep(raw, clean, CleanupMode.Light).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenThaiKeepsItsText_ShouldKeepAndWhenItChangesShouldReject()
    {
        var raw = "วันนี้เราจะคุยกันเรื่องงบประมาณของโครงการใหม่";

        MeaningGuard.Keep(raw, "วันนี้เราจะคุยกันเรื่องงบประมาณของโครงการใหม่ค่ะ", CleanupMode.Light).ShouldBeTrue();
        MeaningGuard.Keep(raw, "พรุ่งนี้ฝนจะตกหนักทั่วภาคเหนือ", CleanupMode.Light).ShouldBeFalse();
    }
}
