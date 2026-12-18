using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Settings;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.Tags;

// A host with the real queue, runner and summary engine, the real webhook outlet and sender, and the real agent (MCP) tools. Only
// the model's socket (a scripted answer that keeps every request) and the webhook receiver are stubbed.
public abstract class TagJourneyFixture : AiApiFixture
{
    private const string DETECT_REPLY = """{"candidates":[{"name":"Meeting","score":95}]}""";
    private static readonly string TRANSCRIPT = string.Join(' ', Enumerable.Repeat("word", 120));

    private readonly ConcurrentQueue<string> _chats = new();
    private int _next;

    protected WebhookReceiver Receiver { get; } = new();

    protected FakeHostAddresses Hosts { get; } = new();

    protected WebhookKit Kit => new(Factory.Services, Clock);

    // What the model's summary answer starts with: a Tags line, or null for none. Set it before a summary is written.
    protected string? ModelTags { get; set; }

    // The text of every request that asked for a summary since the test began (a clean-up or detection call is left out).
    protected IReadOnlyList<string> SummaryRequests => [.. _chats];

    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig) { ["SCRIBEWORKS_PUBLIC_URL"] = "https://scribe.example.test" };

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new(base.NamedHandlers)
    {
        [WebhookHttp.PERSONAL_CLIENT] = Receiver,
        [WebhookHttp.SERVER_CLIENT] = Receiver,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices?.Invoke(services);
        services.Swap<IHostAddresses>(Hosts);
        services.WithWebhookOutlet();
    };

    [OneTimeSetUp]
    public async Task GiveTheServerAModel() => await Ai.SetUpDefaultAsync();

    [SetUp]
    public void ScriptTheModel()
    {
        _chats.Clear();
        ModelTags = null;
        Llm.Respond = Answer;
    }

    protected async Task<(string Email, HttpClient Person)> NewMemberAsync()
    {
        var email = await TestUsers.ApprovedAsync($"journey-{Guid.NewGuid():N}@example.test");
        return (email, ClientFor(email));
    }

    // Uploads a recording long enough to be summarised, and waits until its summary is ready.
    protected async Task<Guid> UploadSummarisedAsync(HttpClient person)
    {
        var request = new CreateRecordingRequest(
            "plaud", "Plaud NotePin", $"tag-journey-{Interlocked.Increment(ref _next)}-{Guid.NewGuid():N}", "Plaud · 5 Dec 07:15",
            new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)), 3_723_000, "Pixel 9", "en", "whisper-small",
            [new SegmentInput(0, 4200, TRANSCRIPT)])
        { SendToWebhooks = true };
        var response = await person.PostAsJsonAsync("/api/recordings", request);
        response.EnsureSuccessStatusCode();
        var id = (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
        await WaitForSummaryAsync(person, id);
        return id;
    }

    protected async Task WaitForSummaryAsync(HttpClient person, Guid id)
    {
        await Kit.EventuallyAsync(async () => (await CardAsync(person, id))["state"]!.GetValue<string>() == "ready", "the summary to be ready");
        await Factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();
    }

    protected static async Task<JsonNode> CardAsync(HttpClient person, Guid id)
        => (await person.GetFromJsonAsync<JsonNode>($"/api/recordings/{id}/summary"))!;

    protected async Task RegenerateAsync(HttpClient person, Guid id)
    {
        (await person.PostAsJsonAsync($"/api/recordings/{id}/summary", new { })).StatusCode.ShouldBe(HttpStatusCode.Accepted);
        await Factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();
        await WaitForSummaryAsync(person, id);
    }

    // A webhook through the API, so the real outlet writes its deliveries. Returns the URL the receiver sees.
    protected static async Task<string> AddWebhookAsync(HttpClient person, string scope)
    {
        var url = $"{(scope == "server" ? "http" : "https")}://hook-{Guid.NewGuid():N}.example.test/hook";
        var response = await person.PostAsJsonAsync("/api/webhooks", new { name = "Tag journey", url, scope, events = new[] { "summary.ready" }, includeText = false, active = true });
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return url;
    }

    // The summary.ready body this recording's webhook delivery carried, once the receiver has it.
    protected async Task<JsonNode> SummaryReadyAsync(string url, Guid recordingId)
    {
        JsonNode? found = null;
        await Kit.EventuallyAsync(() =>
        {
            found = Receiver.Requests.Where(r => r.Url == url).Select(r => JsonNode.Parse(r.Body)!)
                .LastOrDefault(b => b["type"]!.GetValue<string>() == "summary.ready" && b["recording"]!["id"]!.GetValue<Guid>() == recordingId);
            return Task.FromResult(found != null);
        }, $"summary.ready for {recordingId} to reach {url}");
        return found!;
    }

    private HttpResponseMessage Answer(HttpRequestMessage request)
    {
        if (request.Method == HttpMethod.Get)
        {
            return FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.Models(AiKit.DEFAULT_MODEL_ID));
        }

        var body = new StreamReader(request.Content!.ReadAsStream()).ReadToEnd();
        string text;
        if (body.Contains("decide what kind of recording"))
        {
            text = DETECT_REPLY;
        }
        else
        {
            _chats.Enqueue(body);
            text = (ModelTags == null ? "" : $"Tags: {ModelTags}\n") + "## Overview\nAll good.\n## Key points\n- A point [00:10]\n";
        }

        var reply = new JsonObject { ["choices"] = new JsonArray(new JsonObject { ["message"] = new JsonObject { ["role"] = "assistant", ["content"] = text } }) };
        return FakeLlmHandler.Json(HttpStatusCode.OK, reply.ToJsonString());
    }
}
