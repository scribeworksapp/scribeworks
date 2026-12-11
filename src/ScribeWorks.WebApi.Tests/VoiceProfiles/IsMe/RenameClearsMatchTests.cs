using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.IsMe;

// D29: a hand rename to another name ends the match; speakers.named still fires. The same name keeps it.
[TestFixture]
public class RenameClearsMatchTests : IsMeFixture
{
    private async Task RenameAsync(Guid recordingId, int number, string name)
        => (await Client.PatchAsJsonAsync($"/api/recordings/{recordingId}/speakers/{await SpeakerIdAsync(recordingId, number)}", new { name })).EnsureSuccessStatusCode();

    [Test]
    public async Task Rename_OfAMatchedSpeakerToAnotherName_ShouldClearTheMatchAndStillRaiseSpeakersNamed()
    {
        var id = await SeededAsync("rename-clears");
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Confirmed, 0.7);

        await RenameAsync(id, 1, "Robert Lee");

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 1).ShouldBe(new(1, "Robert Lee", VoiceMatch.None, null, null));
        Events.All.Where(e => e.RecordingId == id && e.Type == EventTypes.SPEAKERS_NAMED).Select(e => e.Type).ShouldBe([EventTypes.SPEAKERS_NAMED]);
    }

    [Test]
    public async Task Rename_ToTheSameName_ShouldKeepTheMatch()
    {
        var id = await SeededAsync("rename-same");
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Matched, 0.7);

        await RenameAsync(id, 1, "  lena ");

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(m => m.Number == 1).ShouldBe(new(1, "lena", VoiceMatch.Matched, 0.7, null));
    }
}
