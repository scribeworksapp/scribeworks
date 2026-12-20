using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

[TestFixture]
public class SharedCountsTests : VoiceFixture
{
    private static readonly float[] Print = [0.6f, 0.8f, 0f];

    private async Task<SharedCounts> CountsAsync()
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ISharedVoiceReader>().CountsAsync();
    }

    [Test]
    public async Task CountsAsync_AsPeopleAreAdded_ShouldCountProfilesAndSignaturesThatStand()
    {
        await Voice.SetSwitchAsync(on: true);
        await Voice.SetSharedAsync(on: true);
        var nobody = await CountsAsync();
        nobody.ShouldBe(new SharedCounts(0, 0, nobody.People));

        var signed = await TestUsers.ApprovedAsync("counts-signed@example.test");
        await Voice.SeedSharedProfileAsync(signed, Print, SpeakerModels.EMBEDDING_SHA);
        (await CountsAsync()).ShouldBe(new SharedCounts(1, 1, nobody.People + 1));

        var own = await TestUsers.ApprovedAsync("counts-own@example.test");
        await Voice.SeedProfileAsync(own, Print, SpeakerModels.EMBEDDING_SHA);
        (await CountsAsync()).ShouldBe(new SharedCounts(2, 1, nobody.People + 2));

        var outdated = await TestUsers.ApprovedAsync("counts-outdated@example.test");
        await Voice.SeedSharedProfileAsync(outdated, Print, SpeakerModels.EMBEDDING_SHA, sharedVersion: "shared-0");
        (await CountsAsync()).ShouldBe(new SharedCounts(3, 1, nobody.People + 3));

        var rejected = await TestUsers.RejectedAsync("counts-rejected@example.test");
        await Voice.SeedSharedProfileAsync(rejected, Print, SpeakerModels.EMBEDDING_SHA);
        (await CountsAsync()).ShouldBe(new SharedCounts(3, 1, nobody.People + 3));
    }
}
