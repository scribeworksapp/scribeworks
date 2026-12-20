using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

[TestFixture]
public class SharedOwnOnlyTests : SharedVoiceFixture
{
    private static Task<HttpResponseMessage> StopAsync(HttpClient person, bool removeNames = false)
        => person.PostAsJsonAsync(OWN_ONLY, new { removeNames });

    private async Task<HttpClient> SignedAsync(string email)
    {
        var person = await ReadyOnAsync(email);
        (await SignAsync(person)).EnsureSuccessStatusCode();
        return person;
    }

    [Test]
    public async Task OwnOnly_ShouldClearTheSignatureWriteSharedStoppedAndKeepThePrint()
    {
        const string EMAIL = "stop-basic@example.test";
        using var person = await SignedAsync(EMAIL);
        var before = (await Voice.ReadVoiceAsync(EMAIL)).Profile!;

        using var response = await StopAsync(person);

        response.EnsureSuccessStatusCode();
        var read = await Voice.ReadVoiceAsync(EMAIL);
        (await Voice.ReadSharedConsentIdAsync(EMAIL)).ShouldBeNull();
        read.Events.Count(e => e.Kind == VoiceEventKind.SharedStopped).ShouldBe(1);
        read.Events.Count(e => e.Kind == VoiceEventKind.SharedConsented).ShouldBe(1);
        read.Profile!.Id.ShouldBe(before.Id);
        read.Profile.Print.ShouldBe(before.Print);
        var page = (await response.Content.ReadFromJsonAsync<System.Text.Json.Nodes.JsonNode>())!;
        page["shared"]!["state"]!.GetValue<string>().ShouldBe("own");
        page["profile"]!["consentLabel"]!.GetValue<string>().ShouldNotContain("everyone's recordings");
    }

    [Test]
    public async Task OwnOnly_ShouldRecordThePhonesName()
    {
        const string EMAIL = "stop-client@example.test";
        using var person = await SignedAsync(EMAIL);

        (await StopAsync(person)).EnsureSuccessStatusCode();

        (await Voice.ReadVoiceAsync(EMAIL)).Events.Single(e => e.Kind == VoiceEventKind.SharedStopped).Client.ShouldBe("web");
    }

    [Test]
    public async Task OwnOnly_WithoutRemoveNames_ShouldNotTouchTheNames()
    {
        using var person = await SignedAsync("stop-keep@example.test");

        (await StopAsync(person, removeNames: false)).EnsureSuccessStatusCode();

        Names.Removed.ShouldNotContain(await Voice.ReadUserIdAsync("stop-keep@example.test"));
    }

    [Test]
    public async Task OwnOnly_WithRemoveNames_ShouldAskForTheNamesToGoAfterTheStop()
    {
        const string EMAIL = "stop-remove@example.test";
        using var person = await SignedAsync(EMAIL);

        (await StopAsync(person, removeNames: true)).EnsureSuccessStatusCode();

        Names.Removed.ShouldContain(await Voice.ReadUserIdAsync(EMAIL));
        (await Voice.ReadSharedConsentIdAsync(EMAIL)).ShouldBeNull();
    }

    [Test]
    public async Task OwnOnly_Again_ShouldChangeNothingAndStillRemoveNamesWhenAsked()
    {
        const string EMAIL = "stop-again@example.test";
        using var person = await SignedAsync(EMAIL);
        (await StopAsync(person)).EnsureSuccessStatusCode();
        var userId = await Voice.ReadUserIdAsync(EMAIL);
        var before = await Voice.ReadVoiceAsync(EMAIL);

        (await StopAsync(person)).EnsureSuccessStatusCode();
        var removedBefore = Names.Removed.Count(id => id == userId);
        (await StopAsync(person, removeNames: true)).EnsureSuccessStatusCode();

        var after = await Voice.ReadVoiceAsync(EMAIL);
        after.Events.Count.ShouldBe(before.Events.Count);
        after.Events.Count(e => e.Kind == VoiceEventKind.SharedStopped).ShouldBe(1);
        removedBefore.ShouldBe(0);
        Names.Removed.Count(id => id == userId).ShouldBe(1);
    }

    [Test]
    public async Task OwnOnly_ForSomeoneWhoNeverSigned_ShouldWriteNoEventAndStillRemoveNamesWhenAsked()
    {
        const string EMAIL = "stop-never@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        var before = await Voice.ReadVoiceAsync(EMAIL);

        (await StopAsync(person, removeNames: true)).EnsureSuccessStatusCode();

        (await Voice.ReadVoiceAsync(EMAIL)).Events.Count.ShouldBe(before.Events.Count);
        Names.Removed.ShouldContain(await Voice.ReadUserIdAsync(EMAIL));
    }

    [Test]
    public async Task OwnOnly_WhileTheSwitchIsOff_ShouldStillStop()
    {
        const string EMAIL = "stop-off@example.test";
        using var person = await SignedAsync(EMAIL);
        await Voice.SetSharedAsync(on: false);

        using var response = await StopAsync(person, removeNames: true);

        response.EnsureSuccessStatusCode();
        (await Voice.ReadSharedConsentIdAsync(EMAIL)).ShouldBeNull();
        (await Voice.ReadVoiceAsync(EMAIL)).Events.Count(e => e.Kind == VoiceEventKind.SharedStopped).ShouldBe(1);
        Names.Removed.ShouldContain(await Voice.ReadUserIdAsync(EMAIL));
        (await response.Content.ReadFromJsonAsync<System.Text.Json.Nodes.JsonNode>())!["shared"].ShouldBeNull();
    }

    [Test]
    public async Task OwnOnly_WhenThereIsNoProfile_ShouldBe409NoProfile()
    {
        await Voice.SetSwitchAsync(on: true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("stop-no-profile@example.test"));

        using var response = await StopAsync(person, removeNames: true);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("no_profile");
        Names.Removed.ShouldNotContain(await Voice.ReadUserIdAsync("stop-no-profile@example.test"));
    }

    [Test]
    public async Task OwnOnly_WhenVoiceProfilesAreOff_ShouldBe409VoiceProfilesOff()
    {
        using var person = await SignedAsync("stop-profiles-off@example.test");
        await Voice.SetSwitchAsync(on: false);

        using var response = await StopAsync(person);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("voice_profiles_off");
    }
}
