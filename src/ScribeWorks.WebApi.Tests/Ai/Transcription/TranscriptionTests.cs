using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.Transcription;

[TestFixture]
public class TranscriptionTests : AiApiFixture
{
    private const string MEMBER = "transcribe-member@example.test";
    private const string HEARD = """{"text":" Hello there. ","language":"english"}""";

    private string _lastBody = "";
    private string? _lastContentType;

    [OneTimeSetUp]
    public async Task ApproveMember() => await TestUsers.ApprovedAsync(MEMBER);

    [SetUp]
    public async Task ClearTranscriptionSetting()
    {
        await Ai.TaskAsync(LlmTask.Transcription, null);
        _lastBody = "";
        _lastContentType = null;
        Llm.RespondAsync = async (request, token) =>
        {
            _lastBody = request.Content == null ? "" : await request.Content.ReadAsStringAsync(token);
            _lastContentType = request.Content?.Headers.ContentType?.MediaType;
            return FakeLlmHandler.Json(HttpStatusCode.OK, HEARD);
        };
    }

    [Test]
    public async Task Post_WhenNoModelIsSet_Should409()
    {
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", Form(Wav()));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("transcription_not_set_up");
        Llm.Requests.ShouldBeEmpty();
    }

    [Test]
    public async Task Post_WhenOnlyTheDefaultIsSet_Should409()
    {
        var provider = await Ai.ProviderAsync();
        await Ai.ModelAsync(provider.Id);
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(provider.Id, AiKit.DEFAULT_MODEL_ID));
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", Form(Wav()));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        Llm.Requests.ShouldBeEmpty();
    }

    [Test]
    public async Task Post_WhenAnOpenAiCompatibleModelIsSet_ShouldSendTheClipAsAFormAndAnswerTheText()
    {
        await UseModelAsync("whisper-1", ProviderKind.Custom, apiKey: "sk-secret");
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", Form(Wav(), "th"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = (await AiApiTestData.JsonOf(response))!;
        view["text"]!.GetValue<string>().ShouldBe("Hello there.");
        view["language"]!.GetValue<string>().ShouldBe("english");
        Llm.Requests.ShouldContain("POST /v1/audio/transcriptions Bearer sk-secret");
        _lastContentType.ShouldBe("multipart/form-data");
        _lastBody.ShouldContain("name=model");
        _lastBody.ShouldContain("whisper-1");
        _lastBody.ShouldContain("verbose_json");
        _lastBody.ShouldContain("name=language");
        _lastBody.ShouldContain("filename=audio.wav");
    }

    [Test]
    public async Task Post_WhenAnOpenRouterModelIsSet_ShouldSendJsonWithTheProviderPrivacyAsk()
    {
        await UseModelAsync("openai/whisper-large-v3", ProviderKind.OpenRouter, apiKey: "sk-or-secret");
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", Form(Wav()));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        _lastContentType.ShouldBe("application/json");
        var sent = JsonNode.Parse(_lastBody)!;
        sent["model"]!.GetValue<string>().ShouldBe("openai/whisper-large-v3");
        sent["input_audio"]!["format"]!.GetValue<string>().ShouldBe("wav");
        sent["input_audio"]!["data"]!.GetValue<string>().ShouldNotBeEmpty();
        sent["provider"]!["data_collection"]!.GetValue<string>().ShouldBe("deny");
        sent["language"].ShouldBeNull();
    }

    [Test]
    public async Task Post_WhenItAnswers_ShouldRecordUsageUnderThePersonWithNoAudioOrText()
    {
        await UseModelAsync("whisper-1", ProviderKind.Custom);
        using var member = ClientFor(MEMBER);

        (await member.PostAsync("/api/transcriptions", Form(Wav()))).StatusCode.ShouldBe(HttpStatusCode.OK);

        var call = UsageSpy.Calls.ShouldHaveSingleItem();
        call.Run.Task.ShouldBe(LlmTask.Transcription);
        call.Run.UserId.ShouldNotBeNull();
        call.ByFallback.ShouldBeFalse();
    }

    [Test]
    public async Task Post_WhenTheProviderRefusesTheKey_Should502ProviderKey()
    {
        await UseModelAsync("whisper-1", ProviderKind.Custom);
        Llm.RespondAsync = (_, _) => Task.FromResult(FakeLlmHandler.Json(HttpStatusCode.Unauthorized, "{}"));
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", Form(Wav()));

        response.StatusCode.ShouldBe(HttpStatusCode.BadGateway);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("provider_key");
        UsageSpy.Calls.ShouldBeEmpty();
    }

    [TestCase(HttpStatusCode.PaymentRequired, HttpStatusCode.BadGateway, "provider_credit")]
    [TestCase(HttpStatusCode.TooManyRequests, HttpStatusCode.TooManyRequests, "provider_busy")]
    [TestCase(HttpStatusCode.InternalServerError, HttpStatusCode.BadGateway, "provider_error")]
    [TestCase(HttpStatusCode.BadRequest, HttpStatusCode.BadGateway, "provider_refused")]
    public async Task Post_WhenTheProviderFails_ShouldNameWhatWentWrong(HttpStatusCode upstream, HttpStatusCode expected, string error)
    {
        await UseModelAsync("whisper-1", ProviderKind.Custom);
        Llm.RespondAsync = (_, _) => Task.FromResult(FakeLlmHandler.Json(upstream, "{}"));
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", Form(Wav()));

        response.StatusCode.ShouldBe(expected);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe(error);
    }

    [Test]
    public async Task Post_WhenThePrimaryProviderIsDown_ShouldUseTheFallback()
    {
        var primary = await Ai.ProviderAsync(p =>
        {
            p.Name = "Primary";
            p.Kind = ProviderKind.Custom;
            p.Where = ModelWhere.Cloud;
            p.BaseUrl = "https://primary.example.test/v1";
        });
        var backup = await Ai.ProviderAsync(p =>
        {
            p.Name = "Backup";
            p.Kind = ProviderKind.Custom;
            p.Where = ModelWhere.Cloud;
            p.BaseUrl = "https://backup.example.test/v1";
        });
        await Ai.ModelAsync(primary.Id, "whisper-a");
        await Ai.ModelAsync(backup.Id, "whisper-b");
        await Ai.TaskAsync(LlmTask.Transcription, new ModelRef(primary.Id, "whisper-a"), new ModelRef(backup.Id, "whisper-b"));
        Llm.RespondAsync = (request, _) => Task.FromResult(request.RequestUri!.Host == "primary.example.test"
            ? FakeLlmHandler.Json(HttpStatusCode.Unauthorized, "{}")
            : FakeLlmHandler.Json(HttpStatusCode.OK, HEARD));
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", Form(Wav()));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        UsageSpy.Calls.ShouldHaveSingleItem().ByFallback.ShouldBeTrue();
    }

    [Test]
    public async Task Post_WhenTheFileIsNotAWav_Should400()
    {
        await UseModelAsync("whisper-1", ProviderKind.Custom);
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", Form("this is not audio"u8.ToArray()));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("invalid_audio");
        Llm.Requests.ShouldBeEmpty();
    }

    [Test]
    public async Task Post_WhenThereIsNoFile_Should400()
    {
        await UseModelAsync("whisper-1", ProviderKind.Custom);
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", new MultipartFormDataContent { { new StringContent("th"), "language" } });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("invalid_audio");
    }

    [Test]
    public async Task Post_WhenTheLanguageIsNotACode_Should400()
    {
        await UseModelAsync("whisper-1", ProviderKind.Custom);
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", Form(Wav(), "../etc"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("invalid_language");
    }

    [Test]
    public async Task Post_WhenTheClipComesAsBase64Json_ShouldAnswerTheTextAndPassTheLanguage()
    {
        await UseModelAsync("whisper-1", ProviderKind.Custom);
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", JsonBody(new { input_audio = new { data = Convert.ToBase64String(Wav()), format = "wav" }, language = "th" }));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await AiApiTestData.JsonOf(response))!["text"]!.GetValue<string>().ShouldBe("Hello there.");
        _lastBody.ShouldContain("name=language");
    }

    [TestCase("not base64 at all!")]
    [TestCase("")]
    [TestCase("c29tZSBieXRlcyB0aGF0IGFyZSBub3QgYSB3YXY=")]
    public async Task Post_WhenTheJsonClipIsNotAWav_Should400(string data)
    {
        await UseModelAsync("whisper-1", ProviderKind.Custom);
        using var member = ClientFor(MEMBER);

        var response = await member.PostAsync("/api/transcriptions", JsonBody(new { input_audio = new { data, format = "wav" } }));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("invalid_audio");
        Llm.Requests.ShouldBeEmpty();
    }

    [Test]
    public async Task Post_WhenSignedOut_Should401()
    {
        var response = await AnonymousClient.PostAsync("/api/transcriptions", Form(Wav()));

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Settings_WhenNoTranscriptionModelIsSet_ShouldAskAnAdminToPickOneAndKeepNoTextRoutesCounted()
    {
        var view = (await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai")))!;

        var task = view["tasks"]!.AsArray().Single(t => t!["task"]!.GetValue<string>() == "transcription")!;
        task["taskLabel"]!.GetValue<string>().ShouldBe("Transcription");
        task["usesDefault"]!.GetValue<bool>().ShouldBeFalse();
        task["model"].ShouldBeNull();
        task["note"]!.GetValue<string>().ShouldContain("Pick a speech model");
        view["privacyNote"]!.GetValue<string>().ShouldEndWith("Audio never goes to an LLM.");
    }

    [Test]
    public async Task Settings_WhenATranscriptionModelIsSet_ShouldSayWhereTheAudioGoes()
    {
        await UseModelAsync("openai/whisper-large-v3", ProviderKind.OpenRouter);

        var view = (await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai")))!;

        view["privacyNote"]!.GetValue<string>().ShouldContain("Audio from phones that transcribe on this server goes to OpenRouter and the model's host");
        view["privacyNote"]!.GetValue<string>().ShouldNotContain("Audio never goes to an LLM.");
        var task = view["tasks"]!.AsArray().Single(t => t!["task"]!.GetValue<string>() == "transcription")!;
        task["perHourLabel"]!.GetValue<string>().ShouldBe("Billed by the provider");
    }

    [Test]
    public async Task Put_WhenAnAdminPicksATranscriptionModel_ShouldSaveItWithoutTouchingTheOtherTasks()
    {
        var provider = await Ai.ProviderAsync(p => p.Kind = ProviderKind.Custom);
        await Ai.ModelAsync(provider.Id, "whisper-1");

        var response = await Client.PutAsync("/api/settings/ai/tasks/transcription", JsonBody(new { model = new { providerId = provider.Id, modelId = "whisper-1" }, fallback = (object?)null }));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Ai.ReadTaskAsync(LlmTask.Transcription))!.ModelId.ShouldBe("whisper-1");
    }

    private async Task UseModelAsync(string modelId, ProviderKind kind, string? apiKey = null)
    {
        var provider = await Ai.ProviderAsync(
            p =>
            {
                p.Name = "Speech provider";
                p.Kind = kind;
                p.Where = ModelWhere.Cloud;
                p.BaseUrl = kind == ProviderKind.OpenRouter ? "https://openrouter.ai/api/v1" : "https://speech.example.test/v1";
            },
            apiKey);
        await Ai.ModelAsync(provider.Id, modelId);
        await Ai.TaskAsync(LlmTask.Transcription, new ModelRef(provider.Id, modelId));
    }

    private static MultipartFormDataContent Form(byte[] file, string? language = null)
    {
        var form = new MultipartFormDataContent();
        var content = new ByteArrayContent(file);
        content.Headers.ContentType = new MediaTypeHeaderValue("audio/wav");
        form.Add(content, "file", "phrase.wav");
        if (language != null)
        {
            form.Add(new StringContent(language), "language");
        }

        return form;
    }

    // The 12 bytes every WAV file starts with, then a little silence: the server checks the header, the provider is faked.
    private static byte[] Wav() => [.. "RIFF"u8, 0x24, 0, 0, 0, .. "WAVE"u8, .. new byte[32]];

    private static StringContent JsonBody(object body) => new(System.Text.Json.JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
}
