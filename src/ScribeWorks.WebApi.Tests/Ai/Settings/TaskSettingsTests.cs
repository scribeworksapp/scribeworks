using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Settings;

[TestFixture]
public class TaskSettingsTests : AiApiFixture
{
    [SetUp]
    public async Task ClearTaskSettings()
    {
        foreach (var task in Enum.GetValues<LlmTask>())
        {
            await Ai.TaskAsync(task, null);
        }
    }

    [Test]
    public async Task Put_WhenLocalWithCloudFallback_Should400FallbackLeavesNetwork()
    {
        var local = await ModelAsync("local-one", ModelWhere.Local);
        var cloud = await ModelAsync("cloud-one", ModelWhere.Cloud);

        var response = await PutAsync("summary", local, cloud);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("fallback_leaves_network");
        (await Ai.ReadTaskAsync(LlmTask.Summary))!.ProviderId.ShouldBeNull();
    }

    [Test]
    public async Task Put_WhenCloudWithLocalFallback_ShouldSaveBoth()
    {
        var cloud = await ModelAsync("cloud-two", ModelWhere.Cloud);
        var local = await ModelAsync("local-two", ModelWhere.Local);

        var response = await PutAsync("cleanup", cloud, local);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var saved = await Ai.ReadTaskAsync(LlmTask.Cleanup);
        saved!.ModelId.ShouldBe("cloud-two");
        saved.FallbackModelId.ShouldBe("local-two");
        var cleanup = (await AiApiTestData.JsonOf(response))!["tasks"]!.AsArray().Single(t => t!["task"]!.GetValue<string>() == "cleanup")!;
        cleanup["modelLabel"]!.GetValue<string>().ShouldBe("cloud-two");
        cleanup["fallbackLabel"]!.GetValue<string>().ShouldBe("local-two");
    }

    [Test]
    public async Task Put_WhenUnknownModel_Should400()
    {
        var response = await PutAsync("summary", new { providerId = Guid.NewGuid(), modelId = "nope" }, null);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("unknown_model");
    }

    [Test]
    public async Task PutTask_WhenModelNullAndFallbackUnknown_Should400UnknownModel()
    {
        var response = await PutAsync("summary", null, new { providerId = Guid.NewGuid(), modelId = "nope" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("unknown_model");
    }

    [Test]
    public async Task PutTask_WhenModelNullAndDefaultIsLocalAndFallbackIsCloud_Should400FallbackLeavesNetwork()
    {
        var local = await ModelAsync("local-default", ModelWhere.Local);
        var cloud = await ModelAsync("cloud-fallback", ModelWhere.Cloud);
        (await PutAsync("default", local, null)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var response = await PutAsync("cleanup", null, cloud);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("fallback_leaves_network");
    }

    [Test]
    public async Task Put_WhenClearingDefault_Should400DefaultRequired()
    {
        var response = await PutAsync("default", null, null);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("default_required");
    }

    [Test]
    public async Task Put_WhenClearingSummary_ShouldMakeItUseTheDefault()
    {
        var model = await ModelAsync("default-model", ModelWhere.Local);
        (await PutAsync("default", model, null)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await PutAsync("summary", model, null)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var response = await PutAsync("summary", null, null);

        var summary = (await AiApiTestData.JsonOf(response))!["tasks"]!.AsArray().Single(t => t!["task"]!.GetValue<string>() == "summary")!;
        summary["usesDefault"]!.GetValue<bool>().ShouldBeTrue();
        summary["note"]!.GetValue<string>().ShouldBe("Uses the default.");
    }

    [Test]
    public async Task Put_WhenUnknownTask_Should404()
    {
        (await PutAsync("speakers", null, null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Put_WhenMember_Should403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("task-settings-member@example.test"));
        var model = await ModelAsync("member-model", ModelWhere.Local);

        var response = await member.PutAsJsonAsync("/api/settings/ai/tasks/summary", new { model, fallback = (object?)null });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    private Task<HttpResponseMessage> PutAsync(string task, object? model, object? fallback)
        => Client.PutAsJsonAsync($"/api/settings/ai/tasks/{task}", new { model, fallback });

    private async Task<object> ModelAsync(string modelId, ModelWhere where)
    {
        var provider = await Ai.ProviderAsync(p =>
        {
            p.Name = "Provider of " + modelId;
            p.Where = where;
            p.Kind = where == ModelWhere.Local ? ProviderKind.Local : ProviderKind.Custom;
        });
        await Ai.ModelAsync(provider.Id, modelId);
        return new { providerId = provider.Id, modelId };
    }
}
