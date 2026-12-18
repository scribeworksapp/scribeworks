using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Ai.Settings;

[TestFixture]
public class AiSettingsViewTests : DeviceSignInFixture
{
    private AiKit Ai => new(Factory.Services, Clock);

    [SetUp]
    public async Task ClearTaskSettings()
    {
        foreach (var task in Enum.GetValues<LlmTask>())
        {
            await Ai.TaskAsync(task, null);
        }
    }

    [Test]
    public async Task Member_ShouldGetReadOnlyViewWithoutProviders()
    {
        await SeedAsync();
        using var member = ClientFor(await TestUsers.ApprovedAsync("settings-view-member@example.test"));

        var view = await AiApiTestData.JsonOf(await member.GetAsync("/api/settings/ai"));

        view!["isAdmin"]!.GetValue<bool>().ShouldBeFalse();
        view["providers"]!.AsArray().ShouldBeEmpty();
        // Default, Summary, Clean-up and Transcription: the speech row is always listed, with no model until an admin picks one.
        view["tasks"]!.AsArray().Count.ShouldBe(4);
        view["tasks"]![0]!["modelLabel"]!.GetValue<string>().ShouldBe("big-cloud-model");
        view["tasks"]!.AsArray().ShouldAllBe(t => t!["note"] == null);
        view.ToJsonString().ShouldNotContain("sk-");
    }

    [Test]
    public async Task DeviceSession_ShouldGetReadOnlyView()
    {
        await SeedAsync();
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        var view = await AiApiTestData.JsonOf(await phone.GetAsync("/api/settings/ai"));

        view!["isAdmin"]!.GetValue<bool>().ShouldBeFalse();
        view["providers"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Admin_PrivacyNote_ShouldCountTasksLeavingTheNetwork()
    {
        await SeedAsync();

        var view = await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai"));

        view!["isAdmin"]!.GetValue<bool>().ShouldBeTrue();
        view["privacyNote"]!.GetValue<string>().ShouldBe(
            "Transcript text for 2 of 3 tasks leaves your network, to OpenRouter and the model's host. OpenRouter is set to use only hosts that don't keep the text. Audio never goes to an LLM.");
        view["providers"]!.AsArray().Count.ShouldBe(2);
        var cleanup = view["tasks"]!.AsArray().Single(t => t!["task"]!.GetValue<string>() == "cleanup")!;
        cleanup["perHourLabel"]!.GetValue<string>().ShouldBe("free");
        var summary = view["tasks"]!.AsArray().Single(t => t!["task"]!.GetValue<string>() == "summary")!;
        summary["perHourLabel"]!.GetValue<string>().ShouldBe("$0.004");
        summary["usesDefault"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Admin_WhenNothingIsSetUp_ShouldSayNotSetUp()
    {
        var view = await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai"));

        view!["notSetUp"]!.GetValue<bool>().ShouldBeTrue();
        view["tasks"]![0]!["perHourLabel"]!.GetValue<string>().ShouldBe("No model");
    }

    [Test]
    public async Task Privacy_Put_ShouldFlipDenyDataCollection()
    {
        var model = await SeedAsync();

        var response = await Client.PutAsJsonAsync("/api/settings/ai/privacy", new { denyDataCollection = false });

        var view = await AiApiTestData.JsonOf(response);
        view!["denyDataCollection"]!.GetValue<bool>().ShouldBeFalse();
        view["privacyNote"]!.GetValue<string>().ShouldContain("may use hosts that keep the text");
        var route = await Factory.Services.GetRequiredService<ILlmRouter>().RouteAsync(LlmTask.Summary, null, CancellationToken.None);
        route!.Primary.Endpoint.DenyDataCollection.ShouldBeFalse();
        model.ShouldNotBeNull();
    }

    // Default and Summary on an OpenRouter model, Clean-up on a local one.
    private async Task<ModelRef> SeedAsync()
    {
        var cloud = await Ai.ProviderAsync(p =>
        {
            p.Name = "OpenRouter";
            p.Kind = ProviderKind.OpenRouter;
            p.Where = ModelWhere.Cloud;
            p.BaseUrl = "https://openrouter.ai/api/v1";
        }, "sk-or-secret-3f9a");
        await Ai.ModelAsync(cloud.Id, "vendor/big", m =>
        {
            m.Label = "big-cloud-model";
            m.PriceInPerMillion = 0.25m;
            m.PriceOutPerMillion = 1.75m;
        });
        var local = await Ai.ProviderAsync(p => p.Name = "Office GPU");
        await Ai.ModelAsync(local.Id, "qwen3:14b");
        var main = new ModelRef(cloud.Id, "vendor/big");
        await Ai.TaskAsync(LlmTask.Default, main);
        await Ai.TaskAsync(LlmTask.Cleanup, new ModelRef(local.Id, "qwen3:14b"));
        return main;
    }
}
