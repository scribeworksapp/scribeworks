using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.IsMe;

// Phone-speakers voice tests that look at the events a route raises: the app runs with CapturingRecordingEvents in place of the real bus. Every
// test uses a recording of its own, so a test reads Events.All for that recording only.
public abstract class IsMeFixture : VoicePhoneSpeakersFixture
{
    protected CapturingRecordingEvents Events { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.RemoveAll<IRecordingEvents>();
        services.AddSingleton<IRecordingEvents>(Events);
    };

    // Speakers 1 "Lena" (line 0), 2 and 3 unnamed, as the route tests seed them.
    protected async Task<Guid> SeededAsync(string externalId)
    {
        var id = await CreateAsync(Client, NewRequest(externalId));
        await SeedSpeakersAsync(id, (1, "Lena", [0]), (2, null, [1]), (3, null, [2]));
        return id;
    }

    protected async Task<Guid> SpeakerIdAsync(Guid recordingId, int number)
        => (await ReadSpeakersAsync(recordingId)).Speakers.Single(s => s.Number == number).Id;

    protected async Task<string> OwnerNameAsync()
        => (await JsonOf(await Client.GetAsync("/api/me")))!["name"]!.GetValue<string>();
}
