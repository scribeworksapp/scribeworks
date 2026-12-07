using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Ai.ModelTest;

[TestFixture]
public class ModelTestTests : AiApiFixture
{
    private const string TEST_URL = "/api/settings/ai/models/test";
    private const string SUMMARY_REPLY = """
        {"choices":[{"message":{"role":"assistant","content":"The team agreed to ship on Thursday.\n\n## Actions\n- **Priya:** update the copy [00:04]"}}],"usage":{"prompt_tokens":2914,"completion_tokens":286,"cost":0.0043}}
        """;

    [Test]
    public async Task Test_ShouldRunTheTaskPromptAndLogUsageAsTest()
    {
        Llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.OK, SUMMARY_REPLY);
        var provider = await Ai.ProviderAsync(p =>
        {
            p.Where = ModelWhere.Cloud;
            p.Kind = ProviderKind.Custom;
        });
        var model = await Ai.ModelAsync(provider.Id);
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "model-test-run");

        var response = await Client.PostAsJsonAsync(TEST_URL, Body(provider.Id, model.ModelId, "summary", recordingId));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await AiApiTestData.JsonOf(response);
        body!["usageLabel"]!.GetValue<string>().ShouldBe("2,914 in · 286 out · $0.0043");
        body["sections"]![0]!["heading"]!.GetValue<string>().ShouldBe("Overview");
        body["note"]!.GetValue<string>().ShouldStartWith("≈ per hour");
        Llm.Requests.ShouldContain(r => r.StartsWith("POST", StringComparison.Ordinal));
        var call = UsageSpy.Calls.ShouldHaveSingleItem();
        call.Run.Kind.ShouldBe(LlmCallKind.Test);
        call.Run.RecordingId.ShouldBe(recordingId);
        call.Model.Ref.ShouldBe(new ModelRef(provider.Id, model.ModelId));
        call.ByFallback.ShouldBeFalse();
    }

    [Test]
    public async Task Test_WhenCleanup_ShouldShowTheCleanedText()
    {
        Llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.OK, """{"choices":[{"message":{"role":"assistant","content":"[0] Okay, let's start with the roadmap."}}],"usage":{"prompt_tokens":50,"completion_tokens":10}}""");
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "model-test-clean");

        var response = await Client.PostAsJsonAsync(TEST_URL, Body(provider.Id, model.ModelId, "cleanup", recordingId));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await AiApiTestData.JsonOf(response);
        body!["usageLabel"]!.GetValue<string>().ShouldBe("50 in · 10 out · free");
        UsageSpy.Calls.ShouldHaveSingleItem().Run.Task.ShouldBe(LlmTask.Cleanup);
    }

    [Test]
    public async Task Test_WhenNoAnswer_Should400NoAnswer()
    {
        Llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.OK, """{"choices":[{"message":{"role":"assistant","content":""}}]}""");
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "model-test-empty");

        var response = await Client.PostAsJsonAsync(TEST_URL, Body(provider.Id, model.ModelId, "summary", recordingId));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("no_answer");
    }

    [Test]
    public async Task Test_WhenProviderUnreachable_Should400NoAnswer()
    {
        Llm.Respond = _ => throw new HttpRequestException("refused");
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "model-test-unreachable");

        var response = await Client.PostAsJsonAsync(TEST_URL, Body(provider.Id, model.ModelId, "summary", recordingId));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("no_answer");
    }

    [Test]
    public async Task Test_WhenCleanupPartFails_Should400NoAnswer()
    {
        Llm.Respond = _ => throw new HttpRequestException("refused");
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "model-test-clean-fails");

        var response = await Client.PostAsJsonAsync(TEST_URL, Body(provider.Id, model.ModelId, "cleanup", recordingId));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("no_answer");
    }

    [Test]
    public async Task Test_WhenModelHasNoPrice_ShouldLeaveThePriceSentenceOut()
    {
        Llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.OK, SUMMARY_REPLY);
        var provider = await Ai.ProviderAsync(p => p.Where = ModelWhere.Cloud);
        var model = await Ai.ModelAsync(provider.Id);
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "model-test-no-price");

        var response = await Client.PostAsJsonAsync(TEST_URL, Body(provider.Id, model.ModelId, "summary", recordingId));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var note = (await AiApiTestData.JsonOf(response))!["note"]!.GetValue<string>();
        note.ShouldNotContain("No price");
        note.ShouldEndWith("out for a summary.");
    }

    [Test]
    public async Task Test_WhenUnknownModel_Should400()
    {
        var recordingId = await AiApiTestData.CreateRecordingAsync(Client, "model-test-unknown-model");

        var response = await Client.PostAsJsonAsync(TEST_URL, Body(Guid.NewGuid(), "nope", "summary", recordingId));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("unknown_model");
        UsageSpy.Calls.ShouldBeEmpty();
    }

    [Test]
    public async Task Test_WhenUnknownRecording_Should404()
    {
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);

        var response = await Client.PostAsJsonAsync(TEST_URL, Body(provider.Id, model.ModelId, "summary", Guid.NewGuid()));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        UsageSpy.Calls.ShouldBeEmpty();
    }

    [Test]
    public async Task Samples_ShouldListRecentRecordingsWithTranscripts()
    {
        var id = await AiApiTestData.CreateRecordingAsync(Client, "model-test-sample");

        var response = await Client.GetAsync("/api/settings/ai/samples");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await AiApiTestData.JsonOf(response);
        var mine = body!.AsArray().Single(s => s!["id"]!.GetValue<Guid>() == id);
        mine!["label"]!.GetValue<string>().ShouldBe("Plaud · 5 Dec 07:15 · 1:02:03");
    }

    private static object Body(Guid providerId, string modelId, string task, Guid recordingId)
        => new { model = new { providerId, modelId }, task, recordingId };
}
