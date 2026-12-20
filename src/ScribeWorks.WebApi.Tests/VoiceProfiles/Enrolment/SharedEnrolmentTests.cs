using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Enrolment;

// Consent for both purposes at once (W5), and what making the profile again does to an earlier signature.
[TestFixture]
public class SharedEnrolmentTests : EnrolmentFixture
{
    private static object BothBody(string version = "shared-1", bool agreed = true, bool livesOutside = true, string client = "web")
        => new
        {
            version = "1",
            agreed = true,
            signedName = "Lena Fischer",
            locale = "en-GB",
            client,
            shared = new { version, agreed, livesOutside },
        };

    [TearDown]
    public async Task SwitchesOffAsync()
    {
        await Voice.SetSharedAsync(on: false);
        await Voice.SetSwitchAsync(on: false);
    }

    private static async Task<Guid> ConsentWithAsync(HttpClient client, object body)
    {
        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", body);
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<JsonNode>())!["consentId"]!.GetValue<string>());
    }

    private async Task CreateAsync(HttpClient client, string email, Guid consent)
    {
        foreach (var step in new[] { 1, 2, 3 })
        {
            await Voice.SeedChunkAsync(email, consent, step, FakeVoiceEmbedder.PrintOf(1f), 9000);
        }

        using var response = await client.PostAsJsonAsync(ROOT, new { consentId = consent });
        response.EnsureSuccessStatusCode();
    }

    private async Task<(HttpClient Client, string Email)> SignedPersonAsync(string email)
    {
        await Voice.SetSharedAsync(on: true);
        var (client, _) = await PersonAsync(email);
        await CreateAsync(client, email, await ConsentWithAsync(client, BothBody()));
        return (client, email);
    }

    [Test]
    public async Task Consent_WithASharedPart_ShouldWriteOneConsentedEventThatCarriesBoth()
    {
        await Voice.SetSharedAsync(on: true);
        var (client, email) = await PersonAsync("both-event@example.test");

        await ConsentWithAsync(client, BothBody(client: "Pixel 9"));

        var events = (await Voice.ReadVoiceAsync(email)).Events;
        var consent = events.Single();
        consent.Kind.ShouldBe(VoiceEventKind.Consented);
        consent.ConsentVersion.ShouldBe("1");
        consent.ConsentHash.ShouldBe(VoiceConsentText.Hash(Host, 12));
        consent.SharedVersion.ShouldBe("shared-1");
        consent.SharedHash.ShouldBe(SharedConsentText.Hash(Host, 12, SharedPlaces.Phrase(SharedPlaces.Defaults)));
        consent.Places.ShouldBe(SharedPlaces.Join(SharedPlaces.Defaults));
        (consent.SignedName, consent.Locale, consent.Client, consent.PolicyUrl).ShouldBe(("Lena Fischer", "en-GB", "Pixel 9", Kit.VoiceKit.DEFAULT_POLICY_URL));
    }

    [Test]
    public async Task Consent_WithoutASharedPart_ShouldRecordNoSharedFields()
    {
        var (client, email) = await PersonAsync("both-none@example.test");

        await ConsentAsync(client);

        var consent = (await Voice.ReadVoiceAsync(email)).Events.Single();
        (consent.SharedVersion, consent.SharedHash, consent.Places).ShouldBe((null, null, null));
    }

    [Test]
    public async Task Consent_WithAnOldSharedVersion_ShouldBe400ConsentOutdatedAndWriteNothing()
    {
        await Voice.SetSharedAsync(on: true);
        var (client, email) = await PersonAsync("both-old@example.test");

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", BothBody(version: "shared-0"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_outdated");
        (await Voice.ReadVoiceAsync(email)).Events.ShouldBeEmpty();
    }

    [TestCase(false, true)]
    [TestCase(true, false)]
    public async Task Consent_WithASharedPartMissingATick_ShouldBe400ConsentIncompleteAndWriteNothing(bool agreed, bool livesOutside)
    {
        await Voice.SetSharedAsync(on: true);
        var (client, email) = await PersonAsync($"both-incomplete-{agreed}@example.test");

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", BothBody(agreed: agreed, livesOutside: livesOutside));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_incomplete");
        (await Voice.ReadVoiceAsync(email)).Events.ShouldBeEmpty();
    }

    [Test]
    public async Task Consent_WithASharedPartWhileTheSwitchIsOff_ShouldBe409ForSomeoneWhoNeverSigned()
    {
        var (client, email) = await PersonAsync("both-off@example.test");

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", BothBody());

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("shared_matching_off");
        (await Voice.ReadVoiceAsync(email)).Events.ShouldBeEmpty();
    }

    [Test]
    public async Task Consent_WithASharedPartWhileVoiceProfilesAreOff_ShouldBe409VoiceProfilesOff()
    {
        var (client, _) = await PersonAsync("both-profiles-off@example.test");
        await Voice.SetSwitchAsync(on: false);

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", BothBody());

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("voice_profiles_off");
    }

    [Test]
    public async Task Create_AfterConsentWithBoth_ShouldPointTheNewProfileAtThatConsent()
    {
        await Voice.SetSharedAsync(on: true);
        var (client, email) = await PersonAsync("both-create@example.test");
        var consent = await ConsentWithAsync(client, BothBody());

        await CreateAsync(client, email, consent);

        (await Voice.ReadSharedConsentIdAsync(email)).ShouldBe(consent);
        var read = await Voice.ReadVoiceAsync(email);
        read.Profile!.ConsentVersion.ShouldBe("1");
        read.Events.Select(e => e.Kind).ShouldBe([VoiceEventKind.Consented, VoiceEventKind.Created]);
        (await client.GetFromJsonAsync<JsonNode>(ROOT))!["shared"]!["state"]!.GetValue<string>().ShouldBe("everyone");
        (await client.GetFromJsonAsync<JsonNode>(ROOT))!["profile"]!["consentLabel"]!.GetValue<string>().ShouldEndWith(", also for everyone's recordings");
    }

    [Test]
    public async Task Create_AfterAnOwnOnlyConsent_ShouldStartAtMyRecordingsOnlyAndWriteNoSharedEvent()
    {
        await Voice.SetSharedAsync(on: true);
        var (client, email) = await PersonAsync("both-own-create@example.test");

        await CreateAsync(client, email, await ConsentAsync(client));

        (await Voice.ReadSharedConsentIdAsync(email)).ShouldBeNull();
        (await Voice.ReadVoiceAsync(email)).Events.Select(e => e.Kind).ShouldBe([VoiceEventKind.Consented, VoiceEventKind.Created]);
    }

    [Test]
    public async Task Remake_WithoutASharedPart_ShouldEndSharedMatchingWithSharedStopped()
    {
        var (client, email) = await SignedPersonAsync("remake-without@example.test");
        Clock.Advance(TimeSpan.FromMinutes(1));

        await CreateAsync(client, email, await ConsentAsync(client));

        (await Voice.ReadSharedConsentIdAsync(email)).ShouldBeNull();
        var kinds = (await Voice.ReadVoiceAsync(email)).Events.Select(e => e.Kind).ToList();
        kinds.Count(k => k == VoiceEventKind.SharedStopped).ShouldBe(1);
        kinds.ShouldContain(VoiceEventKind.Remade);
    }

    [Test]
    public async Task Remake_WithoutASharedPartWhileTheSwitchIsOff_ShouldStillEndSharedMatching()
    {
        var (client, email) = await SignedPersonAsync("remake-without-off@example.test");
        await Voice.SetSharedAsync(on: false);
        Clock.Advance(TimeSpan.FromMinutes(1));

        await CreateAsync(client, email, await ConsentAsync(client));

        (await Voice.ReadSharedConsentIdAsync(email)).ShouldBeNull();
        (await Voice.ReadVoiceAsync(email)).Events.Count(e => e.Kind == VoiceEventKind.SharedStopped).ShouldBe(1);
    }

    [Test]
    public async Task Remake_WithASharedPart_ShouldPointAtTheNewConsentAndWriteNoStop()
    {
        var (client, email) = await SignedPersonAsync("remake-with@example.test");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var consent = await ConsentWithAsync(client, BothBody());

        await CreateAsync(client, email, consent);

        (await Voice.ReadSharedConsentIdAsync(email)).ShouldBe(consent);
        (await Voice.ReadVoiceAsync(email)).Events.ShouldNotContain(e => e.Kind == VoiceEventKind.SharedStopped);
    }

    [Test]
    public async Task Remake_WithASharedPartWhileTheSwitchIsOff_ShouldKeepTheChoiceForSomeoneWhoSigned()
    {
        var (client, email) = await SignedPersonAsync("remake-with-off@example.test");
        await Voice.SetSharedAsync(on: false);
        Clock.Advance(TimeSpan.FromMinutes(1));
        var consent = await ConsentWithAsync(client, BothBody());

        await CreateAsync(client, email, consent);

        (await Voice.ReadSharedConsentIdAsync(email)).ShouldBe(consent);
        (await client.GetFromJsonAsync<JsonNode>(ROOT))!["shared"]!["state"]!.GetValue<string>().ShouldBe("paused");
    }

    [Test]
    public async Task Remake_ByAPersonWhoNeverSigned_ShouldWriteNoSharedStopped()
    {
        var (client, email) = await PersonAsync("remake-never@example.test");
        await CreateAsync(client, email, await ConsentAsync(client));
        Clock.Advance(TimeSpan.FromMinutes(1));

        await CreateAsync(client, email, await ConsentAsync(client));

        (await Voice.ReadVoiceAsync(email)).Events.ShouldNotContain(e => e.Kind == VoiceEventKind.SharedStopped);
    }

    [Test]
    public async Task Create_AfterStoppingWithTheOldConsent_ShouldNotBringTheSignatureBack()
    {
        var (client, email) = await SignedPersonAsync("stopped-old-consent@example.test");
        var consent = (await Voice.ReadVoiceAsync(email)).Profile!.ConsentId;
        Clock.Advance(TimeSpan.FromMinutes(1));
        (await client.PostAsJsonAsync("/api/voice-profile/own-only", new { removeNames = false })).EnsureSuccessStatusCode();
        Clock.Advance(TimeSpan.FromMinutes(1));

        await CreateAsync(client, email, consent);

        (await Voice.ReadSharedConsentIdAsync(email)).ShouldBeNull();
    }

    [Test]
    public async Task Create_AfterDeletingWithTheOldConsent_ShouldStartAtMyRecordingsOnly()
    {
        var (client, email) = await SignedPersonAsync("deleted-old-consent@example.test");
        var consent = (await Voice.ReadVoiceAsync(email)).Profile!.ConsentId;
        Clock.Advance(TimeSpan.FromMinutes(1));
        (await client.DeleteAsync(ROOT)).EnsureSuccessStatusCode();
        Clock.Advance(TimeSpan.FromMinutes(1));

        await CreateAsync(client, email, consent);

        (await Voice.ReadSharedConsentIdAsync(email)).ShouldBeNull();
    }

    [Test]
    public async Task Create_AfterDeletingWithAnOwnConsent_ShouldStartAtMyRecordingsOnly()
    {
        var (client, email) = await SignedPersonAsync("deleted-new-profile@example.test");
        Clock.Advance(TimeSpan.FromMinutes(1));
        (await client.DeleteAsync(ROOT)).EnsureSuccessStatusCode();
        Clock.Advance(TimeSpan.FromMinutes(1));

        await CreateAsync(client, email, await ConsentAsync(client));

        (await Voice.ReadSharedConsentIdAsync(email)).ShouldBeNull();
        (await client.GetFromJsonAsync<JsonNode>(ROOT))!["shared"]!["state"]!.GetValue<string>().ShouldBe("own");
    }

    [Test]
    public async Task Create_ShouldKeepAPhonesOwnPrintDownloadTheSameWhateverWasSigned()
    {
        await Voice.SetSharedAsync(on: true);
        var (client, email) = await PersonAsync("both-phone@example.test");
        using var phone = await PhoneClientAsync(email);
        var consent = await ConsentWithAsync(client, BothBody());
        await CreateAsync(client, email, consent);

        var signedBody = await phone.GetStringAsync("/api/voice-profile/phone");
        (await client.PostAsJsonAsync("/api/voice-profile/own-only", new { removeNames = false })).EnsureSuccessStatusCode();
        var stoppedBody = await phone.GetStringAsync("/api/voice-profile/phone");

        stoppedBody.ShouldBe(signedBody);
        JsonNode.Parse(signedBody)!.AsObject().Select(p => p.Key).ShouldBe(["state", "version", "modelSha", "dim", "print", "matchAt", "marginAt"]);
    }

    private string Host => new Uri(Factory.Server.BaseAddress.ToString()).Host;
}
