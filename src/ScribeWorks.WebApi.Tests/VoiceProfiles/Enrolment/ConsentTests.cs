using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Enrolment;

[TestFixture]
public class ConsentTests : EnrolmentFixture
{
    [Test]
    public async Task Consent_ShouldRecordVersionHashNameLocaleClientAndPolicyUrl()
    {
        await Voice.SetSwitchAsync(on: true, months: 6, policyUrl: "https://example.test/policy");
        var (client, email) = await PersonAsync("consent-record@example.test");

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", ConsentBody("  Ada Example  ", client: "Pixel 9"));

        response.EnsureSuccessStatusCode();
        var recorded = (await Voice.ReadVoiceAsync(email)).Events.Single(e => e.Kind == VoiceEventKind.Consented);
        recorded.ConsentVersion.ShouldBe("1");
        recorded.SignedName.ShouldBe("Ada Example");
        recorded.Locale.ShouldBe("en-GB");
        recorded.Client.ShouldBe("Pixel 9");
        recorded.PolicyUrl.ShouldBe("https://example.test/policy");
        recorded.ConsentHash.ShouldBe(VoiceConsentText.Hash(new Uri(Factory.Server.BaseAddress.ToString()).Host, 6));
    }

    [Test]
    public async Task Consent_WhenUnticked_ShouldBe400ConsentIncomplete()
    {
        var (client, _) = await PersonAsync("consent-unticked@example.test");

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", ConsentBody(agreed: false));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_incomplete");
    }

    [Test]
    public async Task Consent_WhenNameBlank_ShouldBe400ConsentIncomplete()
    {
        var (client, email) = await PersonAsync("consent-blank@example.test");

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", ConsentBody("   "));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_incomplete");
        (await Voice.ReadVoiceAsync(email)).Events.ShouldBeEmpty();
    }

    [Test]
    public async Task Consent_WhenOldVersion_ShouldBe400ConsentOutdated()
    {
        var (client, _) = await PersonAsync("consent-old@example.test");

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", ConsentBody(version: "0"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_outdated");
    }

    [Test]
    public async Task Consent_WhenTooLong_ShouldBe400InvalidRequest()
    {
        var (client, _) = await PersonAsync("consent-long@example.test");

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", ConsentBody(new string('x', VoiceEvent.SIGNED_NAME_MAX + 1)));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("invalid_request");
    }

    [Test]
    public async Task Consent_WhenSwitchOff_ShouldBe409()
    {
        await Voice.SetSwitchAsync(on: false);
        var (client, email) = await PersonAsync("consent-off@example.test");

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", ConsentBody());

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await ErrorOf(response)).ShouldBe("voice_profiles_off");
        (await Voice.ReadVoiceAsync(email)).Events.ShouldBeEmpty();
    }

    [Test]
    public async Task Consent_WhenNew_ShouldDeleteTheEarlierConsentsParts()
    {
        var (client, email) = await PersonAsync("consent-new@example.test");
        var first = await ConsentAsync(client);
        await Voice.SeedChunkAsync(email, first, 1, FakeVoiceEmbedder.PrintOf(1f), 9000);
        Clock.Advance(TimeSpan.FromSeconds(1));

        var second = await ConsentAsync(client);

        second.ShouldNotBe(first);
        (await Voice.ReadVoiceAsync(email)).Chunks.ShouldBeEmpty();
    }
}
