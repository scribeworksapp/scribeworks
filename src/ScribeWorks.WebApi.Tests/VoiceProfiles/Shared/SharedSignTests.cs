using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

[TestFixture]
public class SharedSignTests : SharedVoiceFixture
{
    [Test]
    public async Task Sign_ShouldWriteOneSharedConsentedEventAndPointTheProfileAtIt()
    {
        const string EMAIL = "sign-event@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        var before = await Voice.ReadVoiceAsync(EMAIL);

        using var response = await SignAsync(person, SignBody("  Lena Fischer  ", client: "Pixel 9", locale: "en-GB"));

        response.EnsureSuccessStatusCode();
        var read = await Voice.ReadVoiceAsync(EMAIL);
        var signed = read.Events.Single(e => e.Kind == VoiceEventKind.SharedConsented);
        signed.SignedName.ShouldBe("Lena Fischer");
        signed.Locale.ShouldBe("en-GB");
        signed.Client.ShouldBe("Pixel 9");
        signed.PolicyUrl.ShouldBe(VoiceKitPolicy);
        signed.SharedVersion.ShouldBe("shared-1");
        signed.Places.ShouldBe(SharedPlaces.Join(SharedPlaces.Defaults));
        signed.SharedHash.ShouldBe(SharedConsentText.Hash(Host, 12, SharedPlaces.Phrase(SharedPlaces.Defaults)));
        (await Voice.ReadSharedConsentIdAsync(EMAIL)).ShouldBe(signed.Id);
        read.Events.Count.ShouldBe(before.Events.Count + 1);
    }

    [Test]
    public async Task Sign_ShouldKeepThePrintBytesAndTheProfileId()
    {
        const string EMAIL = "sign-print@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        var before = (await Voice.ReadVoiceAsync(EMAIL)).Profile!;

        (await SignAsync(person)).EnsureSuccessStatusCode();

        var after = (await Voice.ReadVoiceAsync(EMAIL)).Profile!;
        after.Id.ShouldBe(before.Id);
        after.Print.ShouldBe(before.Print);
        (after.ModelSha, after.Dim, after.SpeechMs, after.ConsentId, after.CreatedAt).ShouldBe((before.ModelSha, before.Dim, before.SpeechMs, before.ConsentId, before.CreatedAt));
    }

    [Test]
    public async Task Sign_ShouldReturnThePageWithTheChoiceSigned()
    {
        using var person = await ReadyOnAsync("sign-page@example.test");

        using var response = await SignAsync(person);

        var page = (await response.Content.ReadFromJsonAsync<System.Text.Json.Nodes.JsonNode>())!;
        page["shared"]!["state"]!.GetValue<string>().ShouldBe("everyone");
        page["profile"]!["consentLabel"]!.GetValue<string>().ShouldContain(", and on 2 Jan 2026 for everyone's recordings");
        (await PageOfAsync(person)).ToJsonString().ShouldBe(page.ToJsonString());
    }

    [Test]
    public async Task Sign_WithTheAdminsOwnPlaces_ShouldRecordThemAndHashTheirPhrase()
    {
        const string EMAIL = "sign-places@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        await Voice.SetSharedAsync(on: true, "Singapore", "Bavaria");

        (await SignAsync(person)).EnsureSuccessStatusCode();

        var signed = (await Voice.ReadVoiceAsync(EMAIL)).Events.Single(e => e.Kind == VoiceEventKind.SharedConsented);
        signed.Places.ShouldBe("Singapore\nBavaria");
        signed.SharedHash.ShouldBe(SharedConsentText.Hash(Host, 12, "Singapore or Bavaria"));
    }

    [Test]
    public async Task Sign_Twice_ShouldRecordTheSameHashWhenMorePeopleHaveJoined()
    {
        const string EMAIL = "sign-hash@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        (await SignAsync(person)).EnsureSuccessStatusCode();
        await TestUsers.ApprovedAsync("sign-hash-newcomer@example.test");

        (await SignAsync(person)).EnsureSuccessStatusCode();

        var hashes = (await Voice.ReadVoiceAsync(EMAIL)).Events.Where(e => e.Kind == VoiceEventKind.SharedConsented).Select(e => e.SharedHash).ToList();
        hashes.Count.ShouldBe(2);
        hashes[0].ShouldBe(hashes[1]);
    }

    [Test]
    public async Task Sign_WhenOldVersion_ShouldBe400ConsentOutdated()
    {
        using var person = await ReadyOnAsync("sign-old@example.test");

        using var response = await SignAsync(person, SignBody(version: "shared-0"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_outdated");
    }

    [TestCase(false, true, "Lena Fischer")]
    [TestCase(true, false, "Lena Fischer")]
    [TestCase(true, true, "   ")]
    public async Task Sign_WhenATickOrTheNameIsMissing_ShouldBe400ConsentIncompleteAndWriteNothing(bool agreed, bool livesOutside, string name)
    {
        var email = $"sign-incomplete-{agreed}-{livesOutside}-{name.Trim().Length}@example.test";
        using var person = await ReadyOnAsync(email);

        using var response = await SignAsync(person, SignBody(name, agreed, livesOutside));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_incomplete");
        (await Voice.ReadSharedConsentIdAsync(email)).ShouldBeNull();
        (await Voice.ReadVoiceAsync(email)).Events.ShouldNotContain(e => e.Kind == VoiceEventKind.SharedConsented);
    }

    [Test]
    public async Task Sign_WhenNameOrClientIsOutOfBounds_ShouldBe400InvalidRequest()
    {
        using var person = await ReadyOnAsync("sign-invalid@example.test");

        using var tooLong = await SignAsync(person, SignBody(new string('x', VoiceEvent.SIGNED_NAME_MAX + 1)));
        using var noClient = await SignAsync(person, SignBody(client: " "));

        tooLong.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(tooLong)).ShouldBe("invalid_request");
        noClient.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(noClient)).ShouldBe("invalid_request");
    }

    [Test]
    public async Task Sign_WhenVoiceProfilesAreOff_ShouldBe409VoiceProfilesOff()
    {
        using var person = await ReadyOnAsync("sign-profiles-off@example.test");
        await Voice.SetSwitchAsync(on: false);

        using var response = await SignAsync(person);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("voice_profiles_off");
    }

    [Test]
    public async Task Sign_WhenTheSwitchIsOffAndTheyNeverSigned_ShouldBe409SharedMatchingOff()
    {
        const string EMAIL = "sign-never@example.test";
        await ReadyPersonAsync(EMAIL);
        using var person = ClientFor(EMAIL);

        using var response = await SignAsync(person);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("shared_matching_off");
        (await Voice.ReadSharedConsentIdAsync(EMAIL)).ShouldBeNull();
    }

    [Test]
    public async Task Sign_WhenTheSwitchIsOffAndTheyHaveNoProfile_ShouldBe409SharedMatchingOff()
    {
        await Voice.SetSwitchAsync(on: true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("sign-off-none@example.test"));

        using var response = await SignAsync(person);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("shared_matching_off");
    }

    [Test]
    public async Task Sign_WhenTheSwitchIsOffAndTheyAlreadySigned_ShouldSignAgainAndStayPaused()
    {
        const string EMAIL = "sign-off-again@example.test";
        await Voice.SetSwitchAsync(on: true);
        await TestUsers.ApprovedAsync(EMAIL);
        await Voice.SeedSharedProfileAsync(EMAIL, FakeVoiceEmbedder.PrintOf(1), Embedder.ModelSha);
        await Voice.SetLastSeenAsync(EMAIL, Clock.GetUtcNow());
        var first = await Voice.ReadSharedConsentIdAsync(EMAIL);
        using var person = ClientFor(EMAIL);

        using var response = await SignAsync(person);

        response.EnsureSuccessStatusCode();
        (await Voice.ReadSharedConsentIdAsync(EMAIL)).ShouldNotBe(first);
        (await PageOfAsync(person))["shared"]!["state"]!.GetValue<string>().ShouldBe("paused");
    }

    [Test]
    public async Task Sign_WhenThereIsNoProfile_ShouldBe409NoProfile()
    {
        await Voice.SetSwitchAsync(on: true);
        await Voice.SetSharedAsync(on: true);
        using var person = ClientFor(await TestUsers.ApprovedAsync("sign-no-profile@example.test"));

        using var response = await SignAsync(person);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("no_profile");
    }

    [Test]
    public async Task Sign_WhenTheProfileIsNotReady_ShouldBe409NoProfile()
    {
        const string EMAIL = "sign-not-ready@example.test";
        using var person = await ReadyOnAsync(EMAIL);
        Embedder.ModelSha = new string('a', 64);

        using var response = await SignAsync(person);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("no_profile");
        (await Voice.ReadSharedConsentIdAsync(EMAIL)).ShouldBeNull();
    }

    private const string VoiceKitPolicy = ScribeWorks.WebApi.Tests.VoiceProfiles.Kit.VoiceKit.DEFAULT_POLICY_URL;

    private string Host => new Uri(Factory.Server.BaseAddress.ToString()).Host;
}
