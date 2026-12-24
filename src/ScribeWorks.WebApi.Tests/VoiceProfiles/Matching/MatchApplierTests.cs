using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// The pure rule for writing the owner's match onto speakers, when a speaker still holds a colleague's match.
[TestFixture]
public class MatchApplierTests
{
    private const string OWNER = "Sam Lee";

    private static Speaker Colleague(int number) => new()
    {
        Number = number,
        Name = "Lena Fischer",
        VoiceMatch = VoiceMatch.Matched,
        VoiceScore = 0.8,
        VoiceModelSha = "abc",
        VoiceUserId = Guid.NewGuid(),
    };

    [Test]
    public void Apply_WhenNobodyIsFound_ShouldClearAColleaguesMatchAndName()
    {
        var speaker = Colleague(1);

        MatchApplier.Apply([speaker], null, OWNER, "abc");

        (speaker.Name, speaker.VoiceMatch, speaker.VoiceScore, speaker.VoiceModelSha, speaker.VoiceUserId).ShouldBe((null, VoiceMatch.None, null, null, null));
    }

    [Test]
    public void Apply_WhenTheOwnerIsMatchedOnAColleaguesRow_ShouldTakeTheRowAndDropTheColleague()
    {
        var speaker = Colleague(1);

        MatchApplier.Apply([speaker], new MatchApplier.Target(1, VoiceMatch.Matched, 0.9), OWNER, "abc");

        (speaker.Name, speaker.VoiceMatch, speaker.VoiceScore, speaker.VoiceUserId).ShouldBe((OWNER, VoiceMatch.Matched, 0.9, null));
    }

    [Test]
    public void Apply_WhenTheOwnerIsOnlySuggestedOnAColleaguesRow_ShouldDropTheColleagueAndTheirName()
    {
        var speaker = Colleague(1);

        MatchApplier.Apply([speaker], new MatchApplier.Target(1, VoiceMatch.Suggested, 0.6), OWNER, "abc");

        (speaker.Name, speaker.VoiceMatch, speaker.VoiceScore, speaker.VoiceUserId).ShouldBe((null, VoiceMatch.Suggested, 0.6, null));
    }
}
