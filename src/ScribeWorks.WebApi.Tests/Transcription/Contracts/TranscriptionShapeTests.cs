using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Transcription.Contracts;

// Server transcription against src/contracts/: each route answers its golden's shape, the goldens read into their C# types, and the
// refusals. The admin page and its writes are in AdminShapeTests, whose host has fake model files.
[TestFixture]
public class TranscriptionShapeTests : RecordingsFixture
{
    private const string ADMIN = "/api/admin/transcription";
    private static readonly Guid ProviderId = Guid.Parse("6f1d3c52-a8e4-4b0f-9a7d-2b6c1e5f4a30");

    private readonly FakeLlmHandler _llm = new();

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new(base.NamedHandlers) { ["llm"] = _llm };

    [TestCase("GET", "")]
    [TestCase("PUT", "/enabled")]
    [TestCase("POST", "/local/whisper-large-v3-int8/download")]
    [TestCase("DELETE", "/local/whisper-large-v3-int8")]
    [TestCase("PUT", "/offer")]
    [TestCase("PUT", "/default")]
    [TestCase("PUT", "/cloud-allowed")]
    [TestCase("GET", "/cloud/available?providerId=6f1d3c52-a8e4-4b0f-9a7d-2b6c1e5f4a30")]
    [TestCase("POST", "/cloud")]
    [TestCase("DELETE", "/cloud?ref=cloud/6f1d3c52a8e44b0f9a7d2b6c1e5f4a30/openai/whisper-1")]
    public async Task AdminRoute_WhenCalledByAMember_ShouldAnswer403(string method, string path)
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("transcription-shape-member@example.test"));

        var response = await SendAsync(member, method, ADMIN + path, null);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task CloudAvailable_WhenRead_ShouldMatchGolden()
    {
        await ArrangeProviderAsync();
        var response = await Client.GetAsync($"{ADMIN}/cloud/available?providerId={ProviderId}");

        response.EnsureSuccessStatusCode();
        var body = await JsonOfAsync(response);
        body.ShouldNotBeNull();
        ContractShape.AssertMatches(body, "transcription/cloud-available.json");
    }

    [Test]
    public async Task Options_WhenRead_ShouldMatchGolden()
    {
        await ArrangeProviderAsync();
        await ArrangeOfferedAsync();
        using var person = ClientFor(await TestUsers.ApprovedAsync("transcription-shape-options@example.test"));

        var response = await person.GetAsync("/api/settings/transcription");

        response.EnsureSuccessStatusCode();
        var body = await JsonOfAsync(response);
        body.ShouldNotBeNull();
        ContractShape.AssertMatches(body, "transcription/options.json");
    }

    [Test]
    public async Task Consent_WhenGiven_ShouldAnswerTheOptionsAgain()
    {
        await ArrangeProviderAsync();
        await ArrangeOfferedAsync();
        using var person = ClientFor(await TestUsers.ApprovedAsync("transcription-shape-consent@example.test"));

        var response = await person.PutAsJsonAsync("/api/settings/transcription/consent", Golden.Load("transcription/consent-request.json"));

        response.EnsureSuccessStatusCode();
        var body = await JsonOfAsync(response);
        body.ShouldNotBeNull();
        ContractShape.AssertMatches(body, "transcription/options.json");
    }

    [Test]
    public async Task TranscribeOnServer_WhenOwner_ShouldAnswer202WithTheStatus()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("transcription-shape-owner@example.test"));
        var id = await CreateAsync(owner, NewRequest("transcription-shape-1"));
        // The route is real now: it needs audio on the server (set directly, so no speaker run starts) and a model on offer.
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Recordings.SingleAsync(r => r.Id == id)).AudioBlobKey = id.ToString("N");
            (await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID)).ServerTranscriptionEnabled = true;
            db.SpeechModelOffers.Add(new SpeechModelOffer { Ref = "local/whisper-large-v3-turbo-int8", ModelId = "whisper-large-v3-turbo-int8", Label = "Whisper", Offered = true, IsDefault = true, AddedAt = Clock.GetUtcNow() });
            await db.SaveChangesAsync();
        }

        var response = await owner.PostAsJsonAsync($"/api/recordings/{id}/transcription", Golden.Load("recordings/transcribe-on-server-request.json"));

        ((int)response.StatusCode).ShouldBe(202);
        var body = (await JsonOfAsync(response))!.AsObject();
        var golden = Golden.Load("recordings/recording-page-server-queued.json")["transcription"]!.AsObject();
        body.Select(p => p.Key).Order().ShouldBe(golden.Select(p => p.Key).Order());
        body["state"]!.GetValue<string>().ShouldBe("queued");
    }

    [Test]
    public async Task TranscribeOnServer_WhenStranger_ShouldAnswer404()
    {
        using var owner = ClientFor(await TestUsers.ApprovedAsync("transcription-shape-owner2@example.test"));
        using var stranger = ClientFor(await TestUsers.ApprovedAsync("transcription-shape-stranger@example.test"));
        var id = await CreateAsync(owner, NewRequest("transcription-shape-2"));

        var response = await stranger.PostAsJsonAsync($"/api/recordings/{id}/transcription", new TranscribeOnServerRequest(null));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Create_WhenTranscribeOnHasLines_ShouldAnswer400()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("transcription-shape-lines@example.test"));
        var request = NewRequest("transcription-shape-3") with { TranscribeOn = new TranscribeOnInput("server", "local/whisper-large-v3-turbo-int8") };

        var response = await person.PostAsJsonAsync("/api/recordings", request);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOfAsync(response))!["field"]!.GetValue<string>().ShouldBe("segments");
    }

    [Test]
    public async Task Create_WhenTranscribeOnHasSpeakers_ShouldAnswer400()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("transcription-shape-speakers@example.test"));
        var request = NewRequest("transcription-shape-4") with
        {
            Segments = [],
            Speakers = new PhoneSpeakersInput("fake", null, 1, [], []),
            TranscribeOn = new TranscribeOnInput("server", "local/whisper-large-v3-turbo-int8"),
        };

        var response = await person.PostAsJsonAsync("/api/recordings", request);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    // The offers one test arranged are not another test's: the K4 test adds the same model itself.
    [TearDown]
    public async Task ClearOffers()
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().SpeechModelOffers.ExecuteDeleteAsync();
    }

    // The provider the goldens name exists, and answers its speech list from the stub: the route is real now.
    private async Task ArrangeProviderAsync()
    {
        _llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.OK, """{"data":[{"id":"openai/whisper-1","name":"Whisper"},{"id":"openai/gpt-4o-transcribe","name":"GPT-4o Transcribe","pricing":{"prompt":"0.0001","completion":"0"}}]}""");
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (!await db.LlmProviders.AnyAsync(p => p.Id == ProviderId))
        {
            await new AiKit(Factory.Services, Clock).ProviderAsync(p =>
            {
                p.Id = ProviderId;
                p.Name = "OpenRouter";
                p.Kind = ProviderKind.OpenRouter;
                p.Where = ModelWhere.Cloud;
                p.BaseUrl = "https://openrouter.ai/api/v1";
            });
        }
    }

    // The switch is on and one local model is offered and the default, so the phone's options are shown.
    private async Task ArrangeOfferedAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID)).ServerTranscriptionEnabled = true;
        await db.SpeechModelOffers.ExecuteDeleteAsync();
        db.SpeechModelOffers.Add(new SpeechModelOffer { Ref = "local/whisper-large-v3-turbo-int8", ModelId = "whisper-large-v3-turbo-int8", Label = "Whisper", Offered = true, IsDefault = true, AddedAt = Clock.GetUtcNow() });
        await db.SaveChangesAsync();
    }

    [Test]
    public void Goldens_WhenRoundTripped_ShouldMatchTheirTypes()
    {
        ContractErrors.RoundTrip<TranscriptionAdminView>("transcription/admin.json").LocalModels.Count.ShouldBe(4);
        ContractErrors.RoundTrip<TranscriptionAdminView>("transcription/admin-small-server.json").LocalModels.ShouldContain(m => m.GreyedReason != null);
        ContractErrors.RoundTrip<TranscriptionAdminView>("transcription/admin-cloud.json").CloudModels.Count.ShouldBe(2);
        ContractErrors.RoundTrip<List<AvailableCloudModelView>>("transcription/cloud-available.json").Count.ShouldBe(2);
        ContractErrors.RoundTrip<TranscriptionOptionsView>("transcription/options.json").Shown.ShouldBeTrue();
        ContractErrors.RoundTrip<TranscriptionOptionsView>("transcription/options-off.json").Shown.ShouldBeFalse();
        ContractErrors.RoundTrip<CloudSpeechConsentRequest>("transcription/consent-request.json").ProviderId.ShouldBe(ProviderId);
        ContractErrors.RoundTrip<SetTranscriptionEnabledRequest>("transcription/enabled-request.json").Enabled.ShouldBeTrue();
        ContractErrors.RoundTrip<OfferSpeechModelRequest>("transcription/offer-request.json").Offered.ShouldBeTrue();
        ContractErrors.RoundTrip<SetDefaultSpeechModelRequest>("transcription/default-request.json").Ref.ShouldStartWith("local/");
        ContractErrors.RoundTrip<SetCloudSpeechAllowedRequest>("transcription/cloud-allowed-request.json").Allowed.ShouldBeTrue();
        ContractErrors.RoundTrip<AddCloudSpeechModelRequest>("transcription/add-cloud-request.json").ModelId.ShouldBe("openai/whisper-1");
        ContractErrors.RoundTrip<TranscribeOnServerRequest>("recordings/transcribe-on-server-request.json").Model.ShouldNotBeNull();
        ContractErrors.RoundTrip<CreateRecordingRequest>("recordings/create-request-server.json").TranscribeOn!.Where.ShouldBe("server");
    }

    [Test]
    public void ServerPageGoldens_WhenRoundTripped_ShouldCarryTheirState()
    {
        ContractErrors.RoundTrip<RecordingPageView>("recordings/recording-page-server-running.json").Transcription.State.ShouldBe("running");
        ContractErrors.RoundTrip<RecordingPageView>("recordings/recording-page-server-queued.json").Transcription.State.ShouldBe("queued");
        ContractErrors.RoundTrip<RecordingPageView>("recordings/recording-page-server-failed.json").Transcription.CanRetry.ShouldBeTrue();
        ContractErrors.RoundTrip<RecordingPageView>("recordings/recording-page-server-done.json").Transcription.WhereLabel.ShouldNotBeNull();
    }

    [Test]
    public void ErrorGoldens_WhenRoundTripped_ShouldMatchTheErrorBody()
    {
        string[] codes = ["server_transcription_off", "transcript_busy", "no_audio_on_server", "model_in_use", "not_downloaded", "too_big"];
        foreach (var code in codes)
        {
            ContractErrors.RoundTrip<ErrorResponse>($"transcription/error-{code.Replace('_', '-')}.json").Error.ShouldBe(code);
        }
    }

    [Test]
    public async Task RecordingPage_WhenThePhoneTranscribed_ShouldCarryTheNoneState()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("transcription-shape-none@example.test"));
        var id = await CreateAsync(person, NewRequest("transcription-shape-5"));

        var body = await JsonOfAsync(await person.GetAsync($"/api/recordings/{id}"));

        body!["transcription"]!["state"]!.GetValue<string>().ShouldBe("none");
    }

    [Test]
    public void TranscriptionChanged_WhenSerialised_ShouldMatchGolden()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);

        var actual = JsonSerializer.SerializeToNode<LiveEvent>(new TranscriptionChanged(), options);

        JsonNode.DeepEquals(actual, Golden.Load("live/transcriptionChanged.json")).ShouldBeTrue();
    }

    private static Task<HttpResponseMessage> SendAsync(HttpClient client, string method, string url, string? requestGolden)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), url);
        if (!string.IsNullOrEmpty(requestGolden))
        {
            request.Content = JsonContent.Create(Golden.Load(requestGolden));
        }
        else if (method is "PUT" or "POST")
        {
            request.Content = JsonContent.Create(new JsonObject());
        }

        return client.SendAsync(request);
    }

    private static Task<JsonNode?> JsonOfAsync(HttpResponseMessage response) => response.Content.ReadFromJsonAsync<JsonNode>();
}
