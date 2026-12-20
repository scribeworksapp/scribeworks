using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

[TestFixture]
public class SpeakerMatchContextTests
{
    [TestCase(VoiceMatch.Matched)]
    [TestCase(VoiceMatch.Confirmed)]
    [TestCase(VoiceMatch.Suggested)]
    public void Context_WhenTheViewerHasNoIdAndTheOwnerDidNotSign_ShouldShowNothingOnTheOwnersMatch(VoiceMatch match)
    {
        var owner = Guid.NewGuid();
        var context = new SpeakerMatchContext(null, owner, true, new HashSet<Guid>(), new Dictionary<Guid, string> { [owner] = "Sam Lee" });
        var speaker = new Speaker { Id = Guid.NewGuid(), Number = 1, Name = "Sam Lee", VoiceMatch = match, VoiceUserId = null };

        context.IsOwner.ShouldBeFalse();
        context.MarkOf(speaker).ShouldBeNull();
        context.UnmatchOf(speaker).ShouldBe((null, null));
        context.NoteOf([speaker]).ShouldBeNull();
    }
}
