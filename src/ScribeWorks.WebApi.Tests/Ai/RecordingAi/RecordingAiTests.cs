using System.Net;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.RecordingAi;

[TestFixture]
public class RecordingAiTests : AiApiFixture
{
    private const string MEMBER = "ai-card-member@example.test";
    private int _next;

    private RecordingAiSeed Seed => new(Factory.Services, Clock);

    [OneTimeSetUp]
    public async Task ApproveMember() => await TestUsers.ApprovedAsync(MEMBER);

    [Test]
    public async Task Get_ShouldShowTheLatestRunPerTask()
    {
        var (summaryProvider, cleanProvider) = await ProvidersAsync();
        var oldRun = Guid.NewGuid();
        var newRun = Guid.NewGuid();
        var cleanRun = Guid.NewGuid();
        var id = await RecordingAsync(Client);
        await Seed.SummaryAsync(id, [oldRun, newRun]);
        await Seed.CleanupAsync(id, cleanRun);
        await Ai.CallAsync(summaryProvider.Id, c => Summary(c, oldRun, "old-model", 1000, 100, 9m));
        await Ai.CallAsync(summaryProvider.Id, c => Summary(c, newRun, "new-model", 14_210, 812, 0.018m));
        await Ai.CallAsync(cleanProvider.Id, c =>
        {
            c.RunId = cleanRun;
            c.Task = LlmTask.Cleanup;
            c.ModelLabel = "qwen3:14b";
            c.ProviderName = "Office GPU";
            c.InputTokens = 13_950;
            c.OutputTokens = 13_402;
            c.CostUsd = 0m;
        });

        var view = await GetAsync(Client, id);

        var tasks = view["tasks"]!.AsArray();
        tasks.Count.ShouldBe(2);
        var summary = tasks.Single(t => t!["task"]!.GetValue<string>() == "summary")!;
        summary["modelLabel"]!.GetValue<string>().ShouldBe("new-model");
        summary["tokensLabel"]!.GetValue<string>().ShouldBe("14,210 in · 812 out");
        summary["costLabel"]!.GetValue<string>().ShouldBe("$0.018");
        summary["where"]!.GetValue<string>().ShouldBe("cloud");
        summary["byFallback"]!.GetValue<bool>().ShouldBeFalse();
        var cleanup = tasks.Single(t => t!["task"]!.GetValue<string>() == "cleanup")!;
        cleanup["costLabel"]!.GetValue<string>().ShouldBe("free");
        cleanup["providerName"]!.GetValue<string>().ShouldBe("Office GPU");
        view["totalLabel"]!.GetValue<string>().ShouldBe("$0.018");
    }

    [Test]
    public async Task Get_WhenNothingRanYet_ShouldHaveNoTasksAndADashTotal()
    {
        var id = await RecordingAsync(Client);

        var view = await GetAsync(Client, id);

        view["tasks"]!.AsArray().ShouldBeEmpty();
        view["totalLabel"]!.GetValue<string>().ShouldBe("—");
    }

    [Test]
    public async Task Get_WhenFallbackMadeIt_ShouldShowS16()
    {
        var (cloud, local) = await ProvidersAsync();
        await Ai.TaskAsync(LlmTask.Summary, new ModelRef(local.Id, "qwen3:14b"), new ModelRef(cloud.Id, "gemini-flash"));
        var run = Guid.NewGuid();
        var id = await RecordingAsync(Client);
        await Seed.SummaryAsync(id, [run]);
        await Ai.CallAsync(cloud.Id, c =>
        {
            Summary(c, run, "gemini-flash", 9300, 700, 0.003m);
            c.ByFallback = true;
        });

        var summary = (await GetAsync(Client, id))["tasks"]![0]!;

        summary["byFallback"]!.GetValue<bool>().ShouldBeTrue();
        summary["fallbackNote"]!.GetValue<string>().ShouldBe("Made by the fallback: qwen3:14b could not be used");
    }

    [Test]
    public async Task Get_WhenSplit_ShouldShowS15()
    {
        var (cloud, _) = await ProvidersAsync();
        var run = Guid.NewGuid();
        var id = await RecordingAsync(Client);
        await Seed.SummaryAsync(id, [run], parts: 3);
        await Ai.CallAsync(cloud.Id, c => Summary(c, run, "gemini-flash", 9300, 700, 0.003m));

        var summary = (await GetAsync(Client, id))["tasks"]![0]!;

        summary["splitNote"]!.GetValue<string>().ShouldBe("Split into 3 parts: the model holds 8k, so a split summary can miss links between parts");
    }

    [Test]
    public async Task Get_WhenWaiting_ShouldNameTheProvider()
    {
        var (cloud, local) = await ProvidersAsync();
        var run = Guid.NewGuid();
        var id = await RecordingAsync(Client);
        await Seed.SummaryAsync(id, [run]);
        await Seed.CleanupAsync(id, null, waitingFor: local.Id);
        await Ai.CallAsync(cloud.Id, c => Summary(c, run, "gemini-flash", 9300, 700, 0.003m));

        var tasks = (await GetAsync(Client, id))["tasks"]!.AsArray();

        var cleanup = tasks.Single(t => t!["task"]!.GetValue<string>() == "cleanup")!;
        cleanup["waitingFor"]!.GetValue<string>().ShouldBe("Office GPU");
        cleanup["tokensLabel"]!.GetValue<string>().ShouldBe("Waiting");
        tasks.Single(t => t!["task"]!.GetValue<string>() == "summary")!["waitingFor"].ShouldBeNull();
    }

    [Test]
    public async Task Get_WhenNotOwner_Should404()
    {
        var id = await RecordingAsync(Client);
        using var member = ClientFor(MEMBER);

        var response = await member.GetAsync($"/api/recordings/{id}/ai");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Options_WhenMember_ShouldOfferOnlyModelsInUse()
    {
        var (cloud, local) = await ProvidersAsync();
        await Ai.ModelAsync(local.Id, "unused:70b");
        await Ai.TaskAsync(LlmTask.Summary, new ModelRef(cloud.Id, "gemini-flash"), new ModelRef(local.Id, "qwen3:14b"));
        using var member = ClientFor(MEMBER);
        var id = await RecordingAsync(member);

        var regenerate = (await GetAsync(member, id))["regenerate"]!;

        regenerate["canPick"]!.GetValue<bool>().ShouldBeFalse();
        var options = regenerate["options"]!.AsArray();
        options.Select(o => o!["model"]!["modelId"]!.GetValue<string>()).ShouldBe(["qwen3:14b", "gemini-flash"]);
        options[0]!["subLabel"]!.GetValue<string>().ShouldBe("Office GPU · Local · free");
        options[0]!["costLabel"]!.GetValue<string>().ShouldBe("free");
        options[1]!["subLabel"]!.GetValue<string>().ShouldBe("The Summary model · ≈ $0.001");
        options[1]!["label"]!.GetValue<string>().ShouldBe("Regenerate with gemini-flash");
    }

    [Test]
    public async Task Options_WhenAdmin_ShouldAllowPick()
    {
        var id = await RecordingAsync(Client);

        var regenerate = (await GetAsync(Client, id))["regenerate"]!;

        regenerate["canPick"]!.GetValue<bool>().ShouldBeTrue();
    }

    private static void Summary(LlmCall call, Guid run, string model, int input, int output, decimal cost)
    {
        call.RunId = run;
        call.Task = LlmTask.Summary;
        call.ModelId = model;
        call.ModelLabel = model;
        call.ProviderName = "OpenRouter";
        call.Where = ModelWhere.Cloud;
        call.InputTokens = input;
        call.OutputTokens = output;
        call.CostUsd = cost;
        call.CostSource = CostSource.Reported;
    }

    // A cloud provider with the model "gemini-flash" (8k, priced) and a local one called "Office GPU" with "qwen3:14b".
    private async Task<(LlmProvider Cloud, LlmProvider Local)> ProvidersAsync()
    {
        var cloud = await Ai.ProviderAsync(p =>
        {
            p.Name = "OpenRouter";
            p.Kind = ProviderKind.OpenRouter;
            p.Where = ModelWhere.Cloud;
        });
        await Ai.ModelAsync(cloud.Id, "gemini-flash", m =>
        {
            m.PriceInPerMillion = 0.075m;
            m.PriceOutPerMillion = 0.3m;
        });
        var local = await Ai.ProviderAsync(p => p.Name = "Office GPU");
        await Ai.ModelAsync(local.Id, "qwen3:14b");
        return (cloud, local);
    }

    private async Task<Guid> RecordingAsync(HttpClient owner) => await AiApiTestData.CreateRecordingAsync(owner, $"ai-card-{Interlocked.Increment(ref _next)}");

    private static async Task<JsonNode> GetAsync(HttpClient client, Guid id)
    {
        var response = await client.GetAsync($"/api/recordings/{id}/ai");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await AiApiTestData.JsonOf(response))!;
    }
}
