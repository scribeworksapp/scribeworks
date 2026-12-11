using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Enrolment;

// The positive shape of each enrolment route against its golden (the route tests next door check guards only).
[TestFixture]
public class EnrolmentRouteGoldenTests : EnrolmentFixture
{
    private const string DIR = "voice-profiles/";

    [Test]
    public async Task Consent_ShouldMatchConsentResponseGolden()
    {
        var (client, _) = await PersonAsync("golden-consent@example.test");

        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", ConsentBody());

        response.StatusCode.ShouldBe(HttpStatusCode.OK);

        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), DIR + "consent-response.json");
    }

    [Test]
    public async Task Chunk_WhenAccepted_ShouldMatchChunkResultAcceptedGolden()
    {
        var (client, _) = await PersonAsync("golden-accepted@example.test");
        var consent = await ConsentAsync(client);

        using var response = await PostPartAsync(client, consent, 1, 5f);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);

        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), DIR + "chunk-result-accepted.json");
    }

    [Test]
    public async Task Chunk_WhenRejected_ShouldMatchChunkResultRejectedGolden()
    {
        var (client, _) = await PersonAsync("golden-rejected@example.test");
        var consent = await ConsentAsync(client);
        Analyser.Enqueue(new ChunkAnalysis(3100, -50, 0, 20, false, "too_quiet", null));

        using var response = await PostPartAsync(client, consent, 1, 5f);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);

        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), DIR + "chunk-result-rejected.json");
    }

    [Test]
    public async Task Create_ShouldMatchTheReadyPageGolden()
    {
        var (client, email) = await PersonAsync("golden-create@example.test");
        var consent = await ConsentAsync(client);
        foreach (var step in new[] { 1, 2, 3 })
        {
            await Voice.SeedChunkAsync(email, consent, step, FakeVoiceEmbedder.PrintOf(1f), 9000);
        }

        using var response = await client.PostAsJsonAsync(ROOT, new { consentId = consent });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);

        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), DIR + "voice-profile-page-ready.json");
    }

    [Test]
    public async Task Test_ShouldMatchTestResultGolden()
    {
        var (client, email) = await PersonAsync("golden-test@example.test");
        await Voice.SeedProfileAsync(email, FakeVoiceEmbedder.PrintOf(5f), Embedder.ModelSha);

        using var response = await PostTestAsync(client, FakeEnrolmentAudio.BytesOf(5f));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);

        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), DIR + "test-result.json");
    }
}
