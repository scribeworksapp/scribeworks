using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Waiting;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Catalog;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Ai.Providers;
using ScribeWorks.WebApi.Tests.Summaries.Settings;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.Ai.Journeys;

// Whole journeys through HTTP with the real router, completion, engines, queues, usage log and recovery. Only the sockets behind the
// named client "llm" are stubbed, by host: an OpenRouter, an office GPU and a spare local server.
[TestFixture]
public class RoutingJourneyTests : AiApiFixture
{
    private const string PROVIDERS = "/api/settings/ai/providers";
    private const string OPENROUTER_HOST = "openrouter.ai";
    private const string GPU_HOST = "gpu.example.test";
    private const string SPARE_HOST = "spare.example.test";
    private const string OPENROUTER_MODEL = "mistralai/mistral-small-3.2";
    private const string LOCAL_MODEL = "qwen3:14b";
    private const string SPARE_MODEL = "gemma3:12b";
    private const string KEY_PATH = "/api/v1/key";
    private const string CHAT_SUFFIX = "/chat/completions";
    private static readonly string TRANSCRIPT = string.Join(' ', Enumerable.Repeat("word", 120));
    private const string DETECT_REPLY = """{"candidates":[{"name":"Meeting","score":95}]}""";
    private const string SUMMARY_REPLY = "## Overview\nAll good.\n## Key points\n- A point [00:10]\n";

    private readonly ConcurrentQueue<(string Host, string Path)> _seen = new();
    private readonly ConcurrentDictionary<string, HttpStatusCode> _status = new();
    private readonly ConcurrentDictionary<string, bool> _down = new();
    private int _next;

    // The real usage log is wanted here, not the spy.
    protected override Action<IServiceCollection>? ConfigureTestServices => null;

    protected override bool WithRealCleanupEngine => true;

    [SetUp]
    public async Task StartClean()
    {
        _seen.Clear();
        _status.Clear();
        _down.Clear();
        Llm.Respond = Answer;
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.LlmTaskSettings.ExecuteDeleteAsync();
        // Each journey reads usage from an empty log, whatever ran before it in this fixture.
        await db.LlmCalls.ExecuteDeleteAsync();
        await db.LlmProviders.Where(p => p.Id != Guid.Empty).ExecuteUpdateAsync(s => s.SetProperty(p => p.DeletedAt, Clock.GetUtcNow()));
    }

    [Test]
    public async Task LocalCleanupAndCloudSummary_ShouldShowFreeAndCost()
    {
        var gpu = await AddLocalAsync("Office GPU", GPU_HOST, LOCAL_MODEL);
        var cloud = await AddOpenRouterAsync();
        await SetTaskAsync("cleanup", Ref(gpu, LOCAL_MODEL));
        await SetTaskAsync("summary", Ref(cloud, OPENROUTER_MODEL));

        var id = await UploadAsync();
        await WaitForJobsAsync(id);

        var view = (await AiApiTestData.JsonOf(await Client.GetAsync($"/api/recordings/{id}/ai")))!;
        var cleanup = TaskOf(view, "cleanup");
        cleanup["where"]!.GetValue<string>().ShouldBe("local");
        cleanup["costLabel"]!.GetValue<string>().ShouldBe("free");
        cleanup["providerName"]!.GetValue<string>().ShouldBe("Office GPU");
        var summary = TaskOf(view, "summary");
        summary["where"]!.GetValue<string>().ShouldBe("cloud");
        summary["providerName"]!.GetValue<string>().ShouldBe("OpenRouter");
        summary["costLabel"]!.GetValue<string>().ShouldBe("$0.012");
        view["totalLabel"]!.GetValue<string>().ShouldBe("$0.012");

        var rows = await UsageRowsAsync();
        rows.Where(r => r.Contains(",cleanup,run,")).ShouldAllBe(r => r.Contains(",local,") && r.Contains(",free,false"));
        rows.Count(r => r.Contains(",summary,run,") && r.Contains(",cloud,") && r.Contains(",0.006,reported,false")).ShouldBe(2);
        var usage = (await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/usage?month=2026-01")))!;
        usage.ToJsonString().ShouldContain("$0.012");
    }

    [Test]
    public async Task LocalTask_ShouldNeverReachTheCloud()
    {
        var gpu = await AddLocalAsync("Office GPU", GPU_HOST, LOCAL_MODEL);
        var spare = await AddLocalAsync("Spare box", SPARE_HOST, SPARE_MODEL);
        var cloud = await AddOpenRouterAsync();

        var refused = await PutTaskAsync("cleanup", Ref(gpu, LOCAL_MODEL), Ref(cloud, OPENROUTER_MODEL));
        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        AiApiTestData.ErrorOf(await AiApiTestData.JsonOf(refused)).ShouldBe("fallback_leaves_network");

        await SetTaskAsync("cleanup", Ref(gpu, LOCAL_MODEL), Ref(spare, SPARE_MODEL));
        await SetTaskAsync("summary", Ref(spare, SPARE_MODEL));
        _down[GPU_HOST] = true;
        _seen.Clear();

        var id = await UploadAsync();
        await WaitForJobsAsync(id);

        var cleanup = TaskOf((await AiApiTestData.JsonOf(await Client.GetAsync($"/api/recordings/{id}/ai")))!, "cleanup");
        cleanup["byFallback"]!.GetValue<bool>().ShouldBeTrue();
        cleanup["providerName"]!.GetValue<string>().ShouldBe("Spare box");
        cleanup["fallbackNote"]!.GetValue<string>().ShouldNotBeNullOrEmpty();
        _seen.Count(r => r.Host == SPARE_HOST && r.Path.EndsWith(CHAT_SUFFIX)).ShouldBeGreaterThan(0);
        _seen.ShouldNotContain(r => r.Host == OPENROUTER_HOST);
    }

    [Test]
    public async Task NoCredit_ShouldWaitThenComplete()
    {
        var gpu = await AddLocalAsync("Office GPU", GPU_HOST, LOCAL_MODEL);
        var cloud = await AddOpenRouterAsync();
        await SetTaskAsync("cleanup", Ref(gpu, LOCAL_MODEL));
        await SetTaskAsync("summary", Ref(cloud, OPENROUTER_MODEL));
        _status[OPENROUTER_HOST] = HttpStatusCode.PaymentRequired;

        var id = await UploadAsync();
        await EventuallyAsync(async () => await SummaryStateAsync(id) == "waiting", "the summary to wait");

        var alert = (await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai/alerts")))!.AsArray().Single()!;
        alert["code"]!.GetValue<string>().ShouldBe("no_credit");
        var posts = ChatPosts(OPENROUTER_HOST);

        // Credit is still missing, so nothing is retried before the five minutes are up.
        Clock.Advance(TimeSpan.FromMinutes(2));
        await Recovery.RunOnceAsync(CancellationToken.None);
        ChatPosts(OPENROUTER_HOST).ShouldBe(posts);
        (await SummaryStateAsync(id)).ShouldBe("waiting");

        _status.Clear();
        await EventuallyAsync(async () =>
        {
            Clock.Advance(TimeSpan.FromMinutes(1));
            return await SummaryStateAsync(id) == "ready";
        }, "the summary to finish once credit is back");
        await WaitForJobsAsync(id);
        ((await AiApiTestData.JsonOf(await Client.GetAsync("/api/settings/ai/alerts")))!.AsArray()).ShouldBeEmpty();
    }

    private WaitingRecovery Recovery => Factory.Services.GetServices<IHostedService>().OfType<WaitingRecovery>().Single();

    private int ChatPosts(string host) => _seen.Count(r => r.Host == host && r.Path.EndsWith(CHAT_SUFFIX));

    // What each socket says, by host. A chat answer depends on which task asked: its system prompt tells them apart.
    private HttpResponseMessage Answer(HttpRequestMessage request)
    {
        var host = request.RequestUri!.Host;
        var path = request.RequestUri.AbsolutePath;
        _seen.Enqueue((host, path));
        if (_down.ContainsKey(host))
        {
            throw new HttpRequestException("connection refused");
        }
        if (path == KEY_PATH)
        {
            return FakeLlmHandler.Json(HttpStatusCode.OK, ProviderStubs.KEY_OK);
        }
        if (request.Method == HttpMethod.Get)
        {
            return FakeLlmHandler.Json(HttpStatusCode.OK, Listing(host, path));
        }
        if (_status.TryGetValue(host, out var status))
        {
            return FakeLlmHandler.Json(status, "{}");
        }

        var text = ReplyTo(new StreamReader(request.Content!.ReadAsStream()).ReadToEnd());
        var usage = new JsonObject { ["prompt_tokens"] = 1000, ["completion_tokens"] = 200 };
        if (host == OPENROUTER_HOST)
        {
            usage["cost"] = 0.006;
        }
        var reply = new JsonObject
        {
            ["choices"] = new JsonArray(new JsonObject { ["message"] = new JsonObject { ["role"] = "assistant", ["content"] = text } }),
            ["usage"] = usage,
        };
        return FakeLlmHandler.Json(HttpStatusCode.OK, reply.ToJsonString());
    }

    private static string ReplyTo(string body)
    {
        if (body.Contains("decide what kind of recording"))
        {
            return DETECT_REPLY;
        }

        return body.Contains("clean up a speech-to-text") ? $"[0] {TRANSCRIPT}" : SUMMARY_REPLY;
    }

    private static string Listing(string host, string path)
    {
        if (host == OPENROUTER_HOST)
        {
            return path.EndsWith("/endpoints/zdr") ? CatalogFixtures.OPENROUTER_ZDR : CatalogFixtures.OPENROUTER_MODELS;
        }

        return FakeLlmHandler.Models(host == GPU_HOST ? LOCAL_MODEL : SPARE_MODEL);
    }

    private async Task<Guid> AddLocalAsync(string name, string host, string model)
    {
        var response = await Client.PostAsJsonAsync(PROVIDERS, new
        {
            kind = "local",
            name,
            baseUrl = $"http://{host}:11434",
            apiKey = (string?)null,
            where = "local",
            models = new[] { new { modelId = model, contextTokens = 32768 } },
        });
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<ProviderView>())!.Id;
    }

    private async Task<Guid> AddOpenRouterAsync()
    {
        var response = await Client.PostAsJsonAsync(PROVIDERS, new
        {
            kind = "openrouter",
            name = "OpenRouter",
            baseUrl = "https://openrouter.ai/api/v1",
            apiKey = "sk-or-journey-1234",
            where = "cloud",
            models = Array.Empty<object>(),
        });
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<ProviderView>())!.Id;
    }

    private static object Ref(Guid providerId, string modelId) => new { providerId, modelId };

    private Task<HttpResponseMessage> PutTaskAsync(string task, object model, object? fallback = null)
        => Client.PutAsJsonAsync($"/api/settings/ai/tasks/{task}", new { model, fallback });

    private async Task SetTaskAsync(string task, object model, object? fallback = null)
        => (await PutTaskAsync(task, model, fallback)).StatusCode.ShouldBe(HttpStatusCode.OK);

    private async Task<Guid> UploadAsync()
    {
        var request = new CreateRecordingRequest(
            "plaud", "Plaud NotePin", $"routing-journey-{Interlocked.Increment(ref _next)}", "Plaud · 5 Dec 07:15",
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)), 3_723_000, "Pixel 9", "en", "whisper-small",
            [new SegmentInput(0, 4200, TRANSCRIPT)]);
        var response = await Client.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    private async Task<string> SummaryStateAsync(Guid id)
        => (await AiApiTestData.JsonOf(await Client.GetAsync($"/api/recordings/{id}/summary")))!["state"]!.GetValue<string>();

    private async Task<string> CleanupStateAsync(Guid id)
        => (await AiApiTestData.JsonOf(await Client.GetAsync($"/api/recordings/{id}/cleanup")))!["state"]!.GetValue<string>();

    private async Task WaitForJobsAsync(Guid id)
        => await EventuallyAsync(async () => await SummaryStateAsync(id) == "ready" && await CleanupStateAsync(id) == "ready", "the summary and clean-up to finish");

    private static JsonNode TaskOf(JsonNode view, string task) => view["tasks"]!.AsArray().Single(t => t!["task"]!.GetValue<string>() == task)!;

    private async Task<List<string>> UsageRowsAsync()
        => [.. (await (await Client.GetAsync("/api/settings/usage.csv?month=2026-01")).Content.ReadAsStringAsync()).Split('\n', StringSplitOptions.RemoveEmptyEntries).Skip(1)];

    private Task EventuallyAsync(Func<Task<bool>> condition, string what) => new WebhookKit(Factory.Services, Clock).EventuallyAsync(condition, what);
}
