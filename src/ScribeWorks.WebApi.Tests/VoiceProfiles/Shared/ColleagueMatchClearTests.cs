using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.VoiceProfiles.IsMe;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

// Clearing a colleague's match clears the person and the name it gave, whatever the owner is called.
[TestFixture]
public class ColleagueMatchClearTests : IsMeFixture
{
    private async Task<(Guid Recording, Guid Colleague)> MatchedAsync(string externalId, string colleagueEmail)
    {
        var id = await SeededAsync(externalId);
        await TestUsers.ApprovedAsync(colleagueEmail);
        await Voice.SetColleagueMatchAsync(id, 2, colleagueEmail);
        return (id, await Voice.ReadUserIdAsync(colleagueEmail));
    }

    [Test]
    public async Task IsMe_OnAnotherSpeaker_ShouldClearTheColleaguesMatchAndName()
    {
        var (id, colleague) = await MatchedAsync("colleague-isme", "colleague-isme@example.test");
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(colleague);

        (await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{await SpeakerIdAsync(id, 3)}/me", new { isMe = true })).EnsureSuccessStatusCode();

        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
        (await Voice.ReadVoiceUserIdAsync(id, 3)).ShouldBeNull();
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 2).ShouldBe(new(2, null, VoiceMatch.None, null, null));
    }

    [Test]
    public async Task IsMe_WhenNotMeOnAColleaguesMatch_ShouldDropTheName()
    {
        var (id, _) = await MatchedAsync("colleague-notme", "colleague-notme@example.test");

        (await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/{await SpeakerIdAsync(id, 2)}/me", new { isMe = false })).EnsureSuccessStatusCode();

        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 2).ShouldBe(new(2, null, VoiceMatch.Declined, null, null));
    }

    [Test]
    public async Task Rename_OfAColleaguesMatch_ShouldClearThePerson()
    {
        var (id, _) = await MatchedAsync("colleague-rename", "colleague-rename@example.test");

        (await Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{await SpeakerIdAsync(id, 2)}", new { name = "Robert Lee" })).EnsureSuccessStatusCode();

        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 2).ShouldBe(new(2, "Robert Lee", VoiceMatch.None, null, null));
    }
}
