using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Page;

[TestFixture]
public class DeleteTests : PageFixture
{
    [Test]
    public async Task Delete_ShouldHardDeleteTheProfileAndPartsAndWriteDeleted()
    {
        const string EMAIL = "delete-all@example.test";
        var profileId = await ReadyPersonAsync(EMAIL);
        var consentId = (await Voice.ReadVoiceAsync(EMAIL)).Profile!.ConsentId;
        await Voice.SeedChunkAsync(EMAIL, consentId, 1, FakeVoiceEmbedder.PrintOf(2), 9000);
        (await Voice.ReadVoiceAsync(EMAIL)).Profile.ShouldNotBeNull();
        using var person = ClientFor(EMAIL);

        using var response = await person.DeleteAsync(PAGE);

        response.EnsureSuccessStatusCode();
        var read = await Voice.ReadVoiceAsync(EMAIL);
        read.Profile.ShouldBeNull($"profile {profileId} should be gone");
        read.Chunks.ShouldBeEmpty();
        read.Events.Count(e => e.Kind == VoiceEventKind.Deleted).ShouldBe(1);
        read.Events.Count(e => e.Kind == VoiceEventKind.Consented).ShouldBe(1);
    }

    [Test]
    public async Task Delete_WithNoProfile_ShouldReturnThePageAndWriteNoEvent()
    {
        const string EMAIL = "delete-none@example.test";
        await Voice.SetSwitchAsync(on: true);
        await TestUsers.ApprovedAsync(EMAIL);
        using var person = ClientFor(EMAIL);

        using var response = await person.DeleteAsync(PAGE);

        response.EnsureSuccessStatusCode();
        (await Voice.ReadVoiceAsync(EMAIL)).Events.ShouldBeEmpty();
    }

    [Test]
    public async Task Delete_ThenPage_ShouldListThePhoneAsRemovesIt()
    {
        const string EMAIL = "delete-phone@example.test";
        var version = Version(await ReadyPersonAsync(EMAIL));
        await Voice.SeedPhoneCopyAsync(await Voice.SeedDeviceSessionAsync(EMAIL, "Held phone"), version, Clock.GetUtcNow());
        using var person = ClientFor(EMAIL);

        var page = System.Text.Json.Nodes.JsonNode.Parse(await (await person.DeleteAsync(PAGE)).Content.ReadAsStringAsync())!;

        page["state"]!.GetValue<string>().ShouldBe("none");
        page["profile"].ShouldBeNull();
        PlaceOf(page, "Held phone")["stateLabel"]!.GetValue<string>().ShouldBe("Removes it at next sync");
        page["places"]!.AsArray().Count.ShouldBe(1);
    }
}
