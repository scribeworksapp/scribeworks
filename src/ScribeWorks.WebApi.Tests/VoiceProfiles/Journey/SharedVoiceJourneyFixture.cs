using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Serilog;
using Serilog.Events;
using ScribeWorks.WebApi.Tests.Identity.Proxy.SignIn;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.Summaries;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;
using ScribeWorks.WebApi.Tests.Summaries.Settings;
using ScribeWorks.WebApi.Tests.Webhooks;
using static ScribeWorks.WebApi.Tests.VoiceProfiles.Journey.JourneySteps;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// The journey for shared voice matching on the real parts: the real event bus with the real webhook outlet (only the receiver's socket is
// faked), live events, log lines and every reply kept so a test can look for what must never be said. The speaker job's voices, the three
// voice fakes and the summary model are the same fakes the other journeys use.
public abstract class SharedVoiceJourneyFixture : VoiceJourneyFixture
{
    protected const string PUBLIC_URL = "https://scribe.example.test";

    // Sam, Lena, Ben, Dana and a customer speak in this order; the saving step numbers them 1 to 5 by their first line.
    private static readonly SpeakerTurn[] FiveVoices = [new(0, 4200, 7), new(4200, 9800, 3), new(9800, 14_000, 5), new(14_000, 18_000, 8), new(18_000, 22_000, 9)];

    protected ConcurrentQueue<Reply> Replies { get; } = new();

    protected RecordingLiveEvents Live { get; } = new();

    protected CapturedLogs Log { get; } = new();

    protected WebhookReceiver Receiver { get; } = new();

    // The model's socket: a scripted answer that keeps the text of every request that asked for a summary.
    protected FakeLlmHandler Llm { get; } = new();

    private readonly ConcurrentQueue<string> _summaryRequests = new();

    protected IReadOnlyList<string> SummaryRequests => [.. _summaryRequests];

    protected AiKit Ai => new(Factory.Services, Clock);

    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig) { ["SCRIBEWORKS_PUBLIC_URL"] = PUBLIC_URL };

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new(base.NamedHandlers)
    {
        [WebhookHttp.PERSONAL_CLIENT] = Receiver,
        [WebhookHttp.SERVER_CLIENT] = Receiver,
        ["llm"] = Llm,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.RemoveAll<IRecordingEvents>();
        services.AddSingleton<IRecordingEvents, RecordingEvents>();
        services.Swap<ILiveEvents>(Live);
        services.Swap<IHostAddresses>(new FakeHostAddresses());
        services.AddSerilog(logger => logger.MinimumLevel.Is(LogEventLevel.Information).MinimumLevel.Override("Microsoft.EntityFrameworkCore", LogEventLevel.Warning).WriteTo.Sink(Log), preserveStaticLogger: true);
    };

    protected World? Current { get; private set; }

    [OneTimeSetUp]
    public async Task GiveTheServerAModel() => await Ai.SetUpDefaultAsync();

    [SetUp]
    public async Task StartWithSharedOff()
    {
        await Voice.SetSharedAsync(on: false);
        Replies.Clear();
        Live.Clear();
        _summaryRequests.Clear();
        Llm.Respond = Answer;
        Diarizer.Script(FiveVoices);
        Diarizer.ScriptVoices((7, OtherVoice(World.SAM)), (3, OwnerVoice(World.LENA)), (5, OwnerVoice(World.BEN)), (8, OwnerVoice(World.DANA)), (9, OwnerVoice(World.CUSTOMER)));
    }

    private HttpResponseMessage Answer(HttpRequestMessage request)
    {
        if (request.Method == HttpMethod.Get)
        {
            return FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.Models(AiKit.DEFAULT_MODEL_ID));
        }

        var body = new StreamReader(request.Content!.ReadAsStream()).ReadToEnd();
        string text;
        if (body.Contains("decide what kind of recording", StringComparison.Ordinal))
        {
            text = """{"candidates":[{"name":"Meeting","score":95}]}""";
        }
        else
        {
            _summaryRequests.Enqueue(body);
            text = "## Overview\nAll good.\n## Key points\n- A point [00:10]\n";
        }

        var reply = new JsonObject { ["choices"] = new JsonArray(new JsonObject { ["message"] = new JsonObject { ["role"] = "assistant", ["content"] = text } }) };
        return FakeLlmHandler.Json(HttpStatusCode.OK, reply.ToJsonString());
    }

    // Everyone's profile goes, so the next test's people are the only ones with a print of the same voices.
    [TearDown]
    public async Task EveryoneDeletesTheirProfile()
    {
        if (Current is { } world)
        {
            foreach (var person in new[] { world.Lena, world.Ben, world.Dana })
            {
                using var gone = await person.Client.DeleteAsync(PAGE);
            }

            Current = null;
        }
    }

    protected Member Mara { get; private set; } = null!;

    // Step 1 through HTTP, for people of this tag.
    protected async Task<World> WorldAsync(string tag)
    {
        Mara ??= await MemberAsync(ADMIN_EMAIL);
        Current = await SharedWorld.BuildAsync(MemberAsync, Mara, () => Clock.Advance(TimeSpan.FromMinutes(1)), tag);
        return Current;
    }

    protected async Task<Member> MemberAsync(string email)
    {
        if (!string.Equals(email, ADMIN_EMAIL, StringComparison.OrdinalIgnoreCase))
        {
            await TestUsers.ApprovedAsync(email);
        }

        var client = Factory.CreateDefaultClient(new ReplyTape(email, Replies));
        client.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, email);
        var me = (await client.GetFromJsonAsync<JsonNode>("/api/me"))!;
        return new Member(email, client, await Voice.ReadUserIdAsync(email), me["name"]!.GetValue<string>());
    }

    // Sam's meeting: he makes the recording, sends the audio and waits for the speaker run to finish.
    protected async Task<Guid> SamUploadsAsync(World world, string tag)
    {
        var request = NewRequest($"shared-journey-{tag}") with
        {
            SendToWebhooks = true,
            Segments =
            [
                new(0, 4200, "Okay, let's start with the roadmap."),
                new(4200, 9800, "The mobile release is on track."),
                new(9800, 14_000, "The server side needs one more week."),
                new(14_000, 18_000, "I can take the docs."),
                new(18_000, 22_000, "When will it reach our office?"),
            ],
        };
        var id = await CreateAsync(world.Sam.Client, request);
        (await PutAudioAsync(world.Sam.Client, id, new byte[2048])).EnsureSuccessStatusCode();
        await WaitUntilDoneAsync(world.Sam.Client, id);
        return id;
    }

    // Sam's webhook for every event, with the text; returns the address it posts to.
    protected async Task<string> SamListensAsync(World world)
    {
        var url = $"https://hook-{Guid.NewGuid():N}.example.test/hook";
        using var created = await world.Sam.Client.PostAsJsonAsync("/api/webhooks", new { name = "Sam's hook", url, scope = "user", events = EventTypes.All, includeText = true, active = true });
        created.EnsureSuccessStatusCode();
        return url;
    }

    protected IReadOnlyList<ReceivedRequest> SentTo(string url) => [.. Receiver.Requests.Where(r => r.Url == url)];

    // The text of the recording's speakers block as this person sees it: name and mark per number.
    protected static async Task<IReadOnlyList<(int Number, string? Name, string? Match)>> RowsAsync(HttpClient person, Guid recording)
    {
        var speakers = await SpeakersOfAsync(person, recording);
        return [.. speakers["rows"]!.AsArray().Select(r => (r!["number"]!.GetValue<int>(), r["name"]?.GetValue<string>(), r["match"]?.GetValue<string>())).OrderBy(r => r.Item1)];
    }

    // Not what the server told one person about themselves: Dana reading her own page is no leak.
    protected string Everything(int logFrom, Member? except, params string[] more)
    {
        var text = new StringBuilder();
        foreach (var reply in Replies.Where(r => except == null || r.By != except.Email))
        {
            text.AppendLine($"{reply.By} {reply.Request} {reply.Status} {reply.Body}");
        }

        // The database's own command text and change warnings name every column, VoiceScore included, and hold no values.
        foreach (var line in Log.Lines.Skip(logFrom).Where(l => !l.Contains("CommandType=", StringComparison.Ordinal) && !l.Contains("EnableSensitiveDataLogging", StringComparison.Ordinal)))
        {
            text.AppendLine(line);
        }

        foreach (var request in Receiver.Requests)
        {
            text.AppendLine(request.Body);
        }

        foreach (var (_, e) in Live.Sent)
        {
            text.AppendLine(e.ToString());
        }

        foreach (var part in more)
        {
            text.AppendLine(part);
        }

        return text.ToString();
    }
}
