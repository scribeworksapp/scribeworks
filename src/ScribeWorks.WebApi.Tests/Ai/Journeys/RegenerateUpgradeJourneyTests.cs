using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Ai.Usage;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Summaries;
using ScribeWorks.WebApi.Tests.Summaries.Settings;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Ai.Journeys;

// Journeys through the public API on a real host with the real router, queue and engine, and only the "llm" socket faked:
// Regenerate with a model (D8, D13), the upgrade from SCR-3's one endpoint (D15) and the environment provider (D14).
[TestFixture]
public class RegenerateUpgradeJourneyTests : AiApiFixture
{
    private const string MEMBER = "journey-member@example.test";
    private const string UPGRADE_MODEL = "gpt-x";
    private const string BEFORE_AI_MIGRATION = "20261207100209_SuggestedTitles";
    private int _next;
    private Features.Ai.Data.LlmProvider _cloud = null!;
    private Features.Ai.Data.LlmProvider _local = null!;

    [OneTimeSetUp]
    public async Task SetUpServer()
    {
        await TestUsers.ApprovedAsync(MEMBER);
        _cloud = await Ai.ProviderAsync(p =>
        {
            p.Name = "OpenRouter";
            p.Kind = ProviderKind.OpenRouter;
            p.Where = ModelWhere.Cloud;
        });
        await Ai.ModelAsync(_cloud.Id, "gemini-flash");
        _local = await Ai.ProviderAsync(p => p.Name = "Office GPU");
        await Ai.ModelAsync(_local.Id, "qwen3:14b");
        await Ai.ModelAsync(_local.Id, "unused:70b");
        // Both models in use, as the API allows them (D6: a local task never falls back to the cloud).
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(_cloud.Id, "gemini-flash"));
        await Ai.TaskAsync(LlmTask.Summary, new ModelRef(_local.Id, "qwen3:14b"));
    }

    [Test]
    public async Task MemberRegenerate_ShouldOnlyUseModelsInUse()
    {
        using var member = ClientFor(MEMBER);
        var id = await AiApiTestData.CreateRecordingAsync(member, $"journey-member-{Interlocked.Increment(ref _next)}");
        await WhenIdleAsync();
        UsageSpy.Clear();

        var inUse = await member.PostAsJsonAsync($"/api/recordings/{id}/summary", Body("gemini-flash", _cloud.Id));
        await WhenIdleAsync();

        inUse.StatusCode.ShouldBe(System.Net.HttpStatusCode.Accepted);
        var run = UsageSpy.Calls.Where(c => c.Run.Kind == LlmCallKind.Regenerate).ToList();
        run.ShouldNotBeEmpty();
        run.ShouldAllBe(c => c.Run.RecordingId == id && c.Model.Ref == new ModelRef(_cloud.Id, "gemini-flash") && !c.ByFallback);

        UsageSpy.Clear();
        var other = await member.PostAsJsonAsync($"/api/recordings/{id}/summary", Body("unused:70b", _local.Id));
        await WhenIdleAsync();

        other.StatusCode.ShouldBe(System.Net.HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(other)).ShouldBe("model_not_allowed");
        UsageSpy.Calls.ShouldBeEmpty();
    }

    [Test]
    public async Task AdminRegenerate_ShouldUseAnyModel()
    {
        var id = await AiApiTestData.CreateRecordingAsync(Client, $"journey-admin-{Interlocked.Increment(ref _next)}");
        await WhenIdleAsync();
        UsageSpy.Clear();
        var templateId = (await new SummarySeed(Factory.Services, Clock).BuiltInsAsync())[BuiltInTemplates.MEETING];

        var response = await Client.PostAsJsonAsync($"/api/recordings/{id}/summary", new { templateId, model = new { providerId = _local.Id, modelId = "unused:70b" } });
        await WhenIdleAsync();

        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.Accepted);
        var calls = UsageSpy.Calls.Where(c => c.Run.Kind == LlmCallKind.Regenerate).ToList();
        calls.ShouldNotBeEmpty();
        calls.ShouldAllBe(c => c.Model.Ref == new ModelRef(_local.Id, "unused:70b"));
        (await new SummaryProbe(Factory.Services).ReadAsync(id))!.Summary.State.ShouldBe(SummaryState.Ready);
    }

    [Test]
    [SqliteOnly("Seeds SCR-3's row into a SQLite file at the migration before the AI tables; CI's Postgres migration run covers the Postgres twin.")]
    public async Task Upgrade_ShouldKeepSummariesWorking()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var llm = new FakeLlmHandler();
        llm.RespondOk(UPGRADE_MODEL);
        var usage = new RecordingLlmUsageLog();
        try
        {
            await SeedScr3EndpointAsync(dbPath);
            using var factory = TestAppFactory.Create(dbPath, ADMIN_EMAIL, Clock, null, new() { ["llm"] = llm }, services =>
            {
                services.RemoveAll<ILlmUsageLog>();
                services.AddSingleton<ILlmUsageLog>(usage);
            });
            var users = new TestUsers(factory.Services, ADMIN_EMAIL);
            using var admin = ClientFor(factory, await users.AdminAsync());

            var view = (await admin.GetFromJsonAsync<JsonNode>("/api/settings/ai"))!;
            var provider = view["providers"]!.AsArray().Single(p => p!["id"]!.GetValue<Guid>() == LlmProviders.FROM_SETUP_ID)!;
            provider["name"]!.GetValue<string>().ShouldBe("From setup");
            provider["kind"]!.GetValue<string>().ShouldBe("custom");
            provider["where"]!.GetValue<string>().ShouldBe("cloud");
            var defaultTask = view["tasks"]!.AsArray().Single(t => t!["task"]!.GetValue<string>() == "default")!;
            defaultTask["model"]!["providerId"]!.GetValue<Guid>().ShouldBe(LlmProviders.FROM_SETUP_ID);
            defaultTask["model"]!["modelId"]!.GetValue<string>().ShouldBe(UPGRADE_MODEL);

            var templateId = (await new SummarySeed(factory.Services, Clock).BuiltInsAsync())[BuiltInTemplates.MEETING];
            var recording = await AiApiTestData.CreateRecordingAsync(admin, "journey-upgrade-1");
            await factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();
            usage.Clear();
            var response = await admin.PostAsJsonAsync($"/api/recordings/{recording}/summary", new { templateId });
            await factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();

            response.StatusCode.ShouldBe(System.Net.HttpStatusCode.Accepted);
            (await new SummaryProbe(factory.Services).ReadAsync(recording))!.Summary.State.ShouldBe(SummaryState.Ready);
            usage.Calls.ShouldNotBeEmpty();
            usage.Calls.ShouldAllBe(c => c.Model.Ref == new ModelRef(LlmProviders.FROM_SETUP_ID, UPGRADE_MODEL) && c.Run.Task == LlmTask.Summary);
            llm.Requests.ShouldContain(r => r.StartsWith("POST ") && r.Contains("/chat/completions"));
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Environment_ShouldLockTheDefault()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        var llm = new FakeLlmHandler();
        llm.RespondOk("env-model");
        var usage = new RecordingLlmUsageLog();
        var config = new Dictionary<string, string?>
        {
            [LlmSetup.BASE_URL_KEY] = "https://llm.example.test/v1",
            [LlmSetup.API_KEY_KEY] = "env-key-9z8y",
            [LlmSetup.MODEL_KEY] = "env-model",
        };
        try
        {
            using var factory = TestAppFactory.Create(dbPath, ADMIN_EMAIL, Clock, config, new() { ["llm"] = llm }, services =>
            {
                services.RemoveAll<ILlmUsageLog>();
                services.AddSingleton<ILlmUsageLog>(usage);
            });
            var users = new TestUsers(factory.Services, ADMIN_EMAIL);
            using var admin = ClientFor(factory, await users.AdminAsync());

            var view = (await admin.GetFromJsonAsync<JsonNode>("/api/settings/ai"))!;

            view["lockedByEnvironment"]!.GetValue<bool>().ShouldBeTrue();
            var provider = view["providers"]!.AsArray().Single(p => p!["id"]!.GetValue<Guid>() == LlmProviders.ENVIRONMENT_ID)!;
            provider["name"]!.GetValue<string>().ShouldBe("From environment");
            provider["locked"]!.GetValue<bool>().ShouldBeTrue();
            provider["keyLast4"]!.GetValue<string>().ShouldBe("9z8y");
            var defaultTask = view["tasks"]!.AsArray().Single(t => t!["task"]!.GetValue<string>() == "default")!;
            defaultTask["locked"]!.GetValue<bool>().ShouldBeTrue();
            defaultTask["model"]!["providerId"]!.GetValue<Guid>().ShouldBe(LlmProviders.ENVIRONMENT_ID);
            defaultTask["model"]!["modelId"]!.GetValue<string>().ShouldBe("env-model");

            var templateId = (await new SummarySeed(factory.Services, Clock).BuiltInsAsync())[BuiltInTemplates.MEETING];
            var recording = await AiApiTestData.CreateRecordingAsync(admin, "journey-env-1");
            await factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();
            usage.Clear();
            var summarise = await admin.PostAsJsonAsync($"/api/recordings/{recording}/summary", new { templateId });
            await factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();

            summarise.StatusCode.ShouldBe(System.Net.HttpStatusCode.Accepted);

            usage.Calls.ShouldNotBeEmpty();
            usage.Calls.ShouldAllBe(c => c.Model.Ref == new ModelRef(LlmProviders.ENVIRONMENT_ID, "env-model"));

            var change = await admin.PutAsJsonAsync("/api/settings/ai/tasks/default", new { model = new { providerId = LlmProviders.ENVIRONMENT_ID, modelId = "other-model" }, fallback = (object?)null });
            change.StatusCode.ShouldBe(System.Net.HttpStatusCode.Conflict);
            AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(change)).ShouldBe("locked_by_environment");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private Task WhenIdleAsync() => Factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();

    private static object Body(string modelId, Guid providerId) => new { model = new { providerId, modelId } };

    // A database as SCR-3 left it: one saved endpoint and model, before the AI migration runs on the host's start.
    private static async Task SeedScr3EndpointAsync(string dbPath)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
        await using var db = new AppDbContext(options);
        await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE_AI_MIGRATION);
        await db.Database.ExecuteSqlRawAsync(
            $"""INSERT INTO "LlmSettings" ("Id","BaseUrl","ProtectedApiKey","KeyLast4","Model","ContextTokens","AutoSummarise","DefaultMode","BackfillRunning") VALUES (1,'https://api.example.test/v1',NULL,NULL,'{UPGRADE_MODEL}',32000,1,'Detect',0);""");
    }
}
