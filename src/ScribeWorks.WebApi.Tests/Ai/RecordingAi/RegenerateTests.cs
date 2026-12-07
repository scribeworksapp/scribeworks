using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Ai.RecordingAi;

// Regenerate with a model (D8, D13): the pick is checked in the service and stored on the summary for the worker to route.
[TestFixture]
public class RegenerateTests : QueueFixture
{
    private const string MEMBER = "regenerate-member@example.test";
    private int _next;

    private AiKit Ai => new(Factory.Services, Clock);

    [OneTimeSetUp]
    public async Task ApproveMember() => await TestUsers.ApprovedAsync(MEMBER);

    [Test]
    public async Task Summarise_WithModel_ShouldRunOnThatModel()
    {
        var (_, local) = await ModelsAsync();
        var id = await UploadAsync();
        await WhenIdleAsync();

        var response = await Client.PostAsJsonAsync($"/api/recordings/{id}/summary", Body(local.Id, "qwen3:14b"));

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        await WhenIdleAsync();
        var summary = (await Probe.ReadAsync(id))!.Summary;
        summary.OverrideProviderId.ShouldBe(local.Id);
        summary.OverrideModelId.ShouldBe("qwen3:14b");
    }

    [Test]
    public async Task Summarise_WithoutModel_ShouldClearAnOldPick()
    {
        var (_, local) = await ModelsAsync();
        var id = await UploadAsync();
        await Client.PostAsJsonAsync($"/api/recordings/{id}/summary", Body(local.Id, "qwen3:14b"));
        await WhenIdleAsync();

        await Client.PostAsJsonAsync($"/api/recordings/{id}/summary", new { });
        await WhenIdleAsync();

        (await Probe.ReadAsync(id))!.Summary.OverrideModelId.ShouldBeNull();
    }

    [Test]
    public async Task Summarise_WhenMemberPicksAModelATaskUses_ShouldRun()
    {
        var (cloud, _) = await ModelsAsync();
        using var member = ClientFor(MEMBER);
        var id = await AiApiTestData.CreateRecordingAsync(member, $"regenerate-{Interlocked.Increment(ref _next)}");

        var response = await member.PostAsJsonAsync($"/api/recordings/{id}/summary", Body(cloud.Id, "gemini-flash"));

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
    }

    [Test]
    public async Task Summarise_WhenMemberPicksUnusedModel_Should400ModelNotAllowed()
    {
        var (_, local) = await ModelsAsync();
        await Ai.ModelAsync(local.Id, "unused:70b");
        using var member = ClientFor(MEMBER);
        var id = await AiApiTestData.CreateRecordingAsync(member, $"regenerate-{Interlocked.Increment(ref _next)}");

        var response = await member.PostAsJsonAsync($"/api/recordings/{id}/summary", Body(local.Id, "unused:70b"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("model_not_allowed");
    }

    [Test]
    public async Task Summarise_WhenAdminPicksAnyModel_ShouldRun()
    {
        var (_, local) = await ModelsAsync();
        await Ai.ModelAsync(local.Id, "unused:70b");
        var id = await UploadAsync();

        var response = await Client.PostAsJsonAsync($"/api/recordings/{id}/summary", Body(local.Id, "unused:70b"));

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        await WhenIdleAsync();
        (await Probe.ReadAsync(id))!.Summary.OverrideModelId.ShouldBe("unused:70b");
    }

    [Test]
    public async Task Summarise_WhenModelUnknown_Should400()
    {
        var id = await UploadAsync();

        var response = await Client.PostAsJsonAsync($"/api/recordings/{id}/summary", Body(Guid.NewGuid(), "nothing"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("unknown_model");
    }

    [Test]
    public async Task Summarise_WhenMemberPicksUnknownModel_Should400UnknownModel()
    {
        using var member = ClientFor(MEMBER);
        var id = await AiApiTestData.CreateRecordingAsync(member, $"regenerate-{Interlocked.Increment(ref _next)}");

        var response = await member.PostAsJsonAsync($"/api/recordings/{id}/summary", Body(Guid.NewGuid(), "nothing"));

        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("unknown_model");
    }

    private static object Body(Guid providerId, string modelId) => new { model = new { providerId, modelId } };

    // A cloud model and a local one, both used by the Summary task.
    private async Task<(Features.Ai.Data.LlmProvider Cloud, Features.Ai.Data.LlmProvider Local)> ModelsAsync()
    {
        var cloud = await Ai.ProviderAsync(p =>
        {
            p.Name = "OpenRouter";
            p.Kind = ProviderKind.OpenRouter;
            p.Where = ModelWhere.Cloud;
        });
        await Ai.ModelAsync(cloud.Id, "gemini-flash");
        var local = await Ai.ProviderAsync(p => p.Name = "Office GPU");
        await Ai.ModelAsync(local.Id, "qwen3:14b");
        await Ai.TaskAsync(LlmTask.Summary, new ModelRef(local.Id, "qwen3:14b"), new ModelRef(cloud.Id, "gemini-flash"));
        return (cloud, local);
    }
}
