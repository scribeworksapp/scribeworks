using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// The admin page and the answer of every write against the goldens the web page is built on. The server is arranged so that no label
// the goldens have is empty: a default, two instances and a run this week.
[TestFixture]
public class AdminShapeTests : CloudAdminFixture
{
    [SetUp]
    public async Task ArrangeABusyServer()
    {
        OnInstance(TURBO, PARAKEET);

        // A provider the goldens name, with a price on its model, and the hosted model added and offered.
        await OpenRouterAsync(ProviderId);
        ListIs(OpenRouterList(("openai/whisper-1", "Whisper", "0.0001")));
        await AllowCloudAsync(true);
        await AddOfferedAsync(ProviderId, "openai/whisper-1");
        (await OfferAsync("local/" + TURBO, true)).EnsureSuccessStatusCode();
        (await DefaultAsync("local/" + TURBO)).EnsureSuccessStatusCode();
        var ids = new[] { await NewRecordingAsync("shape-a"), await NewRecordingAsync("shape-b") };
        var now = Clock.GetUtcNow();
        await ChangeDbAsync(async db =>
        {
            foreach (var id in ids)
            {
                var recording = await db.Recordings.SingleAsync(r => r.Id == id);
                (recording.TranscribeState, recording.TranscribeClaimedBy, recording.TranscribeLeaseUntil) = (TranscribeState.Done, $"instance-{id:N}", now);
            }

            db.LlmCalls.Add(new LlmCall
            {
                Id = Guid.NewGuid(),
                RunId = Guid.NewGuid(),
                RecordingId = ids[0],
                Task = LlmTask.Transcription,
                Kind = LlmCallKind.Run,
                ProviderId = TranscriptionUsage.SERVER_PROVIDER_ID,
                ModelId = "local/" + TURBO,
                ProviderName = "This server",
                ModelLabel = "Whisper",
                Where = ModelWhere.Local,
                AudioMs = 60_000,
                At = now,
            });
        });
    }

    [Test]
    public async Task AdminPage_WhenRead_ShouldMatchGolden()
    {
        var body = await JsonOfAsync(await Client.GetAsync(ROUTE));

        body.ShouldNotBeNull();
        ContractShape.AssertMatches(body, "transcription/admin.json");
        ContractShape.AssertMatches(body, "transcription/admin-cloud.json");
    }

    [TestCase("PUT", "/enabled", "transcription/enabled-request.json")]
    [TestCase("POST", "/local/whisper-large-v3-int8/download", "")]
    [TestCase("DELETE", "/local/whisper-large-v3-int8", "")]
    [TestCase("PUT", "/offer", "transcription/offer-request.json")]
    [TestCase("PUT", "/default", "transcription/default-request.json")]
    [TestCase("PUT", "/cloud-allowed", "transcription/cloud-allowed-request.json")]
    [TestCase("POST", "/cloud", "transcription/add-cloud-request.json")]
    [TestCase("DELETE", "/cloud?ref=cloud/6f1d3c52a8e44b0f9a7d2b6c1e5f4a30/openai/whisper-1", "")]
    public async Task AdminWrite_WhenCalled_ShouldAnswerTheWholePage(string method, string path, string requestGolden)
    {
        var response = await SendAsync(method, ROUTE + path, requestGolden);

        ((int)response.StatusCode).ShouldBeInRange(200, 202);
        var body = await JsonOfAsync(response);
        body.ShouldNotBeNull();
        ContractShape.AssertMatches(body, "transcription/admin.json");
    }

    private Task<HttpResponseMessage> SendAsync(string method, string url, string requestGolden)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), url);
        if (requestGolden.Length > 0)
        {
            request.Content = JsonContent.Create(Golden.Load(requestGolden));
        }

        return Client.SendAsync(request);
    }

    private static Task<JsonNode?> JsonOfAsync(HttpResponseMessage response) => response.Content.ReadFromJsonAsync<JsonNode>();
}
