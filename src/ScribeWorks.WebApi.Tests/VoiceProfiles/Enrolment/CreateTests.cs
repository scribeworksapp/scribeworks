using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Enrolment;

// Parts are seeded with Voice.SeedChunkAsync, so these tests don't depend on the part route.
[TestFixture]
public class CreateTests : EnrolmentFixture
{
    [Test]
    public async Task Create_WhenUnder20s_ShouldBe400NotEnoughSpeech()
    {
        var (client, email) = await PersonAsync("create-short@example.test");
        var consent = await ConsentAsync(client);
        await Voice.SeedChunkAsync(email, consent, 1, FakeVoiceEmbedder.PrintOf(1f), 9000);
        await Voice.SeedChunkAsync(email, consent, 2, FakeVoiceEmbedder.PrintOf(1f), 10_000);

        using var response = await client.PostAsJsonAsync(ROOT, new { consentId = consent });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("not_enough_speech");
        (await Voice.ReadVoiceAsync(email)).Profile.ShouldBeNull();
    }

    [Test]
    public async Task Create_ShouldIgnorePartsOlderThan30Minutes()
    {
        var (client, email) = await PersonAsync("create-old@example.test");
        var consent = await ConsentAsync(client);
        var old = Clock.GetUtcNow().AddMinutes(-31);
        await Voice.SeedChunkAsync(email, consent, 1, FakeVoiceEmbedder.PrintOf(1f), 12_000, old);
        await Voice.SeedChunkAsync(email, consent, 2, FakeVoiceEmbedder.PrintOf(1f), 9000);
        await Voice.SeedChunkAsync(email, consent, 3, FakeVoiceEmbedder.PrintOf(1f), 9000);

        using var response = await client.PostAsJsonAsync(ROOT, new { consentId = consent });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("not_enough_speech");
    }

    [Test]
    public async Task Create_WhenConsentUnknown_ShouldBe400()
    {
        var (client, _) = await PersonAsync("create-unknown@example.test");
        await ConsentAsync(client);

        using var response = await client.PostAsJsonAsync(ROOT, new { consentId = Guid.NewGuid() });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("consent_unknown");
    }

    [Test]
    public async Task Create_ShouldStoreTheNormalisedMeanAndDeleteTheParts()
    {
        var (client, email) = await PersonAsync("create-mean@example.test");
        var consent = await ConsentAsync(client);
        await Voice.SeedChunkAsync(email, consent, 1, FakeVoiceEmbedder.PrintOf(1f), 9000);
        await Voice.SeedChunkAsync(email, consent, 2, FakeVoiceEmbedder.PrintOf(2f), 9000);
        await Voice.SeedChunkAsync(email, consent, 3, FakeVoiceEmbedder.PrintOf(1f), 9000);

        using var response = await client.PostAsJsonAsync(ROOT, new { consentId = consent });

        response.EnsureSuccessStatusCode();
        var read = await Voice.ReadVoiceAsync(email);
        read.Chunks.ShouldBeEmpty();
        var profile = read.Profile!;
        profile.Print.ShouldBe(VoicePrints.MeanNormalised([FakeVoiceEmbedder.PrintOf(1f), FakeVoiceEmbedder.PrintOf(2f), FakeVoiceEmbedder.PrintOf(1f)]));
        (profile.ModelSha, profile.Dim, profile.SpeechMs, profile.ConsentId, profile.ConsentVersion)
            .ShouldBe((Embedder.ModelSha, FakeVoiceEmbedder.DIM, 27_000, consent, "1"));
    }

    [Test]
    public async Task Create_ShouldReturnThePageFromIVoiceProfiles()
    {
        var (client, email) = await PersonAsync("create-page@example.test");
        var consent = await ConsentAsync(client);
        await SeedReadyPartsAsync(email, consent);

        using var response = await client.PostAsJsonAsync(ROOT, new { consentId = consent });

        var created = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        var page = (await client.GetFromJsonAsync<JsonNode>(ROOT))!;
        created.ToJsonString().ShouldBe(page.ToJsonString());
        created["profile"].ShouldNotBeNull();
    }

    [Test]
    public async Task Create_Again_ShouldWriteRemadeWithANewProfileId()
    {
        var (client, email) = await PersonAsync("create-again@example.test");
        var first = await ConsentAsync(client);
        await SeedReadyPartsAsync(email, first);
        (await client.PostAsJsonAsync(ROOT, new { consentId = first })).EnsureSuccessStatusCode();
        var firstId = (await Voice.ReadVoiceAsync(email)).Profile!.Id;
        Clock.Advance(TimeSpan.FromMinutes(1));
        var second = await ConsentAsync(client);
        await SeedReadyPartsAsync(email, second);

        using var response = await client.PostAsJsonAsync(ROOT, new { consentId = second });

        response.EnsureSuccessStatusCode();
        var read = await Voice.ReadVoiceAsync(email);
        read.Profile!.Id.ShouldNotBe(firstId);
        read.Profile.ConsentId.ShouldBe(second);
        read.Events.Select(e => e.Kind).Where(k => k is VoiceEventKind.Created or VoiceEventKind.Remade)
            .ShouldBe([VoiceEventKind.Created, VoiceEventKind.Remade]);
    }

    private async Task SeedReadyPartsAsync(string email, Guid consent)
    {
        foreach (var step in new[] { 1, 2, 3 })
        {
            await Voice.SeedChunkAsync(email, consent, step, FakeVoiceEmbedder.PrintOf(1f), 9000);
        }
    }
}
