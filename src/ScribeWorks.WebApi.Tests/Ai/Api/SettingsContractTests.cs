using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Ai.Api;

[TestFixture]
public class SettingsContractTests : AiApiFixture
{
    // The golden's tasks have a model and a fallback, so every task gets both.
    [SetUp]
    public async Task SeedTaskSettings()
    {
        var provider = await Ai.ProviderAsync(p => p.Name = "Contract GPU");
        await Ai.ModelAsync(provider.Id, "main-model");
        await Ai.ModelAsync(provider.Id, "backup-model");
        foreach (var task in Enum.GetValues<LlmTask>())
        {
            await Ai.TaskAsync(task, new ModelRef(provider.Id, "main-model"), new ModelRef(provider.Id, "backup-model"));
        }
    }

    [Test]
    public async Task Get_ShouldReturnTheGoldenShape()
    {
        var response = await Client.GetAsync("/api/settings/ai");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/settings-admin.json");
    }

    [Test]
    public async Task Get_WhenMember_ShouldReturnTheMemberGoldenShape()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("settings-member@example.test"));

        var response = await member.GetAsync("/api/settings/ai");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/settings-member.json");
    }

    [Test]
    public async Task PutTask_ShouldReturnTheGoldenShape()
    {
        var provider = await Ai.ProviderAsync();
        await Ai.ModelAsync(provider.Id, "put-main");
        await Ai.ModelAsync(provider.Id, "put-backup");

        var response = await Client.PutAsJsonAsync("/api/settings/ai/tasks/summary", new
        {
            model = new { providerId = provider.Id, modelId = "put-main" },
            fallback = new { providerId = provider.Id, modelId = "put-backup" },
        });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/settings-admin.json");
    }

    [Test]
    public async Task PutTask_WhenDefaultHasNoModel_Should400DefaultRequired()
    {
        var response = await Client.PutAsJsonAsync("/api/settings/ai/tasks/default", new { model = (object?)null, fallback = (object?)null });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("default_required");
    }

    [Test]
    public async Task PutTask_WhenModelUnknown_Should400UnknownModel()
    {
        var response = await Client.PutAsJsonAsync("/api/settings/ai/tasks/summary", new { model = new { providerId = Guid.NewGuid(), modelId = "nope" }, fallback = (object?)null });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("unknown_model");
    }

    [Test]
    public async Task PutTask_WhenLocalFallsBackToCloud_Should400FallbackLeavesNetwork()
    {
        var local = await SeedLocalModelAsync();
        var cloud = await Ai.ProviderAsync(p =>
        {
            p.Name = "Cloud provider";
            p.Kind = ProviderKind.Custom;
            p.Where = ModelWhere.Cloud;
        });
        await Ai.ModelAsync(cloud.Id, "cloud-model");

        var response = await Client.PutAsJsonAsync("/api/settings/ai/tasks/summary", new { model = local, fallback = new { providerId = cloud.Id, modelId = "cloud-model" } });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(response)).ShouldBe("fallback_leaves_network");
    }

    [Test]
    public async Task PutPrivacy_ShouldReturnTheGoldenShape()
    {
        var response = await Client.PutAsJsonAsync("/api/settings/ai/privacy", new { denyDataCollection = false });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await AiApiTestData.JsonOf(response), "ai/settings-admin.json");
    }

    private async Task<object> SeedLocalModelAsync()
    {
        var provider = await Ai.ProviderAsync();
        var model = await Ai.ModelAsync(provider.Id);
        return new { providerId = provider.Id, modelId = model.ModelId };
    }
}
