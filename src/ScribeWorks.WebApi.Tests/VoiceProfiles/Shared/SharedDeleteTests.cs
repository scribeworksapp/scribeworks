using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

[TestFixture]
public class SharedDeleteTests : SharedVoiceFixture
{
    private async Task<HttpClient> SignedAsync(string email)
    {
        var person = await ReadyOnAsync(email);
        (await SignAsync(person)).EnsureSuccessStatusCode();
        return person;
    }

    [Test]
    public async Task Delete_ShouldLeaveNoSignatureActiveAndKeepTheEventsAsProof()
    {
        const string EMAIL = "delete-signed@example.test";
        using var person = await SignedAsync(EMAIL);

        (await person.DeleteAsync(PAGE)).EnsureSuccessStatusCode();

        var read = await Voice.ReadVoiceAsync(EMAIL);
        read.Profile.ShouldBeNull();
        (await Voice.ReadSharedConsentIdAsync(EMAIL)).ShouldBeNull();
        read.Events.Select(e => e.Kind).ShouldBe([VoiceEventKind.Consented, VoiceEventKind.SharedConsented, VoiceEventKind.Deleted]);
        (await PageOfAsync(person))["shared"]!["state"]!.GetValue<string>().ShouldBe("own");
    }

    [Test]
    public async Task Delete_WithoutRemoveNames_ShouldNotTouchTheNames()
    {
        using var person = await SignedAsync("delete-keep@example.test");

        (await person.DeleteAsync(PAGE)).EnsureSuccessStatusCode();
        (await person.DeleteAsync($"{PAGE}?removeNames=false")).EnsureSuccessStatusCode();

        Names.Removed.ShouldNotContain(await Voice.ReadUserIdAsync("delete-keep@example.test"));
    }

    [Test]
    public async Task Delete_WithRemoveNames_ShouldAskForTheNamesToGo()
    {
        const string EMAIL = "delete-remove@example.test";
        using var person = await SignedAsync(EMAIL);

        (await person.DeleteAsync($"{PAGE}?removeNames=true")).EnsureSuccessStatusCode();

        Names.Removed.ShouldContain(await Voice.ReadUserIdAsync(EMAIL));
        (await Voice.ReadVoiceAsync(EMAIL)).Profile.ShouldBeNull();
    }

    [Test]
    public async Task Delete_WhenNothingToDelete_ShouldStillRemoveNamesWhenAsked()
    {
        const string EMAIL = "delete-remove-none@example.test";
        await Voice.SetSwitchAsync(on: true);
        using var person = ClientFor(await TestUsers.ApprovedAsync(EMAIL));

        (await person.DeleteAsync($"{PAGE}?removeNames=true")).EnsureSuccessStatusCode();

        Names.Removed.ShouldContain(await Voice.ReadUserIdAsync(EMAIL));
    }
}
