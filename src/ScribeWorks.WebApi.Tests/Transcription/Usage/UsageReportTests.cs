using System.Net;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Features.Transcription.Usage;
using ScribeWorks.WebApi.Tests.Ai.Api;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Ai.Usage;

namespace ScribeWorks.WebApi.Tests.Transcription.Usage;

[TestFixture]
public class UsageReportTests : AiApiFixture
{
    private const string MEMBER = "transcription-usage-member@example.test";
    private const long HOUR_MS = 3_600_000;
    private const long MINUTE_MS = 60_000;
    private int _next;
    private Guid _cloud;
    private HttpClient _member = null!;

    [OneTimeSetUp]
    public async Task Setup()
    {
        _member = ClientFor(await TestUsers.ApprovedAsync(MEMBER));
        _cloud = (await Ai.ProviderAsync(p =>
        {
            p.Name = "Speech cloud";
            p.Where = ModelWhere.Cloud;
        })).Id;
    }

    [OneTimeTearDown]
    public void DisposeMember() => _member.Dispose();

    [Test]
    public async Task Transcription_LocalAndCloud_ShouldShowInTheRowAndThePerson()
    {
        var recording = await RecordingAsync(Client);
        var day = UsageTestData.On(2025, 5, 10);
        await TranscriptionCallAsync(recording, day, 6 * HOUR_MS + 5 * MINUTE_MS, null, local: true, label: "Whisper large-v3-turbo");
        await TranscriptionCallAsync(recording, day, HOUR_MS + 42 * MINUTE_MS, 0.46m, local: false, label: "gpt-transcribe");

        var view = await GetAsync(Client, "2025-05");

        var rows = Rows(view, "Transcription");
        rows.Count.ShouldBe(2);
        var local = rows.Single(r => r["where"]!.GetValue<string>() == "local");
        local["detail"]!.GetValue<string>().ShouldBe("Whisper large-v3-turbo, on this server");
        local["callsLabel"]!.GetValue<string>().ShouldBe("1");
        local["audioLabel"]!.GetValue<string>().ShouldBe("6 h 05 min");
        local["costLabel"]!.GetValue<string>().ShouldBe("—");
        var cloud = rows.Single(r => r["where"]!.GetValue<string>() == "cloud");
        cloud["detail"]!.GetValue<string>().ShouldBe("gpt-transcribe");
        cloud["audioLabel"]!.GetValue<string>().ShouldBe("1 h 42 min");
        cloud["costLabel"]!.GetValue<string>().ShouldBe("$0.460");
        var person = view["byPerson"]!.AsArray().Single()!;
        person["callsLabel"]!.GetValue<string>().ShouldBe("2");
        person["audioLabel"]!.GetValue<string>().ShouldBe("7 h 47 min");
        person["costLabel"]!.GetValue<string>().ShouldBe("$0.460");
        person["recordings"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task Summary_WithATranscriptionCall_ShouldLeaveTranscriptionOut()
    {
        var recording = await RecordingAsync(Client);
        var day = UsageTestData.On(2025, 6, 10);
        await UsageTestData.CallAsync(Ai, _cloud, recording, day, input: 1000, output: 200, cost: 0.5m);
        await TranscriptionCallAsync(recording, day, HOUR_MS, 0.25m, local: false, label: "gpt-transcribe");

        var view = await GetAsync(Client, "2025-06");

        var summary = Rows(view, "Summary").Single();
        summary["tokensLabel"]!.GetValue<string>().ShouldBe("1,200");
        summary["costLabel"]!.GetValue<string>().ShouldBe("$0.500");
        summary["callsLabel"]!.GetValue<string>().ShouldBe("1");
        summary["audioLabel"]!.GetValue<string>().ShouldBe("—");
        Rows(view, "Transcription").Single()["costLabel"]!.GetValue<string>().ShouldBe("$0.250");
    }

    [Test]
    public async Task Transcription_WithNoCallsInTheMonth_ShouldHaveNoRow()
    {
        var view = await GetAsync(Client, "2025-07");

        Rows(view, "Transcription").ShouldBeEmpty();
    }

    [Test]
    public async Task Transcription_WhenTheProviderReportedNoCost_ShouldBeUnknownNotFree()
    {
        var recording = await RecordingAsync(Client);
        await TranscriptionCallAsync(recording, UsageTestData.On(2025, 8, 3), HOUR_MS, null, local: false, label: "gpt-transcribe");

        var view = await GetAsync(Client, "2025-08");

        Rows(view, "Transcription").Single()["costLabel"]!.GetValue<string>().ShouldBe("unknown");
        view["byPerson"]!.AsArray().Single()!["costLabel"]!.GetValue<string>().ShouldBe("unknown");
    }

    [TestCase(1, 15_000L, "1 min")]
    [TestCase(2, 59 * 60_000L + 29_000, "59 min")]
    [TestCase(3, 59 * 60_000L + 30_000, "1 h 00 min")]
    [TestCase(4, 100 * 3_600_000L, "100 h 00 min")]
    public async Task Transcription_ShouldRoundItsAudioToTheMinuteAndNeverToNone(int month, long audioMs, string label)
    {
        var recording = await RecordingAsync(Client);
        await TranscriptionCallAsync(recording, UsageTestData.On(2024, month, 3), audioMs, 0.1m, local: false, label: "gpt-transcribe");

        var view = await GetAsync(Client, $"2024-{month:00}");

        Rows(view, "Transcription").Single()["audioLabel"]!.GetValue<string>().ShouldBe(label);
    }

    [Test]
    public async Task Transcription_OfOneRecordingTwice_ShouldCountBothRunsOnce()
    {
        var recording = await RecordingAsync(Client);
        var day = UsageTestData.On(2025, 9, 3);
        await TranscriptionCallAsync(recording, day, 30 * MINUTE_MS, 0.1m, local: false, label: "gpt-transcribe");
        await TranscriptionCallAsync(recording, day.AddHours(1), 30 * MINUTE_MS, 0.1m, local: false, label: "gpt-transcribe");

        var view = await GetAsync(Client, "2025-09");

        var row = Rows(view, "Transcription").Single();
        row["callsLabel"]!.GetValue<string>().ShouldBe("2");
        row["audioLabel"]!.GetValue<string>().ShouldBe("1 h 00 min");
        row["costLabel"]!.GetValue<string>().ShouldBe("$0.200");
        var person = view["byPerson"]!.AsArray().Single()!;
        person["callsLabel"]!.GetValue<string>().ShouldBe("2");
        person["recordings"]!.GetValue<int>().ShouldBe(1);
        Card(view, "Recordings processed")["value"]!.GetValue<string>().ShouldBe("1");
    }

    [Test]
    public async Task Transcription_WhenTwoProvidersOfferOneModelName_ShouldNameTheProviderOnEachRow()
    {
        var recording = await RecordingAsync(Client);
        var day = UsageTestData.On(2025, 11, 3);
        var other = (await Ai.ProviderAsync(p => p.Name = "Other cloud")).Id;
        await TranscriptionCallAsync(recording, day, 2 * HOUR_MS, 0.1m, local: false, label: "gpt-transcribe");
        await Ai.CallAsync(other, c =>
        {
            c.RecordingId = recording;
            c.At = day;
            c.Task = LlmTask.Transcription;
            c.ProviderName = "Other cloud";
            c.ModelId = "gpt-transcribe";
            c.ModelLabel = "gpt-transcribe";
            c.AudioMs = HOUR_MS;
        });

        var view = await GetAsync(Client, "2025-11");

        Rows(view, "Transcription").ConvertAll(r => r["detail"]!.GetValue<string>()).ShouldBe(["gpt-transcribe, Speech cloud", "gpt-transcribe, Other cloud"]);
    }

    [Test]
    public async Task Transcription_WhenMember_ShouldShowOnlyTheirOwn()
    {
        var mine = await RecordingAsync(_member);
        var theirs = await RecordingAsync(Client);
        var day = UsageTestData.On(2025, 10, 3);
        await TranscriptionCallAsync(mine, day, 10 * MINUTE_MS, 0.05m, local: false, label: "gpt-transcribe");
        await TranscriptionCallAsync(theirs, day, 5 * HOUR_MS, 3m, local: false, label: "gpt-transcribe");

        var view = await GetAsync(_member, "2025-10");

        var row = Rows(view, "Transcription").Single();
        row["callsLabel"]!.GetValue<string>().ShouldBe("1");
        row["audioLabel"]!.GetValue<string>().ShouldBe("10 min");
        view["byPerson"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Transcription_FromTheRunnersLog_ShouldBeFreeLocallyAndShowAudio()
    {
        var recording = await RecordingAsync(Client);
        var owner = await OwnerIdAsync(recording);
        var log = Factory.Services.GetRequiredService<ITranscriptionUsageLog>();
        var local = SpeechModelRef.Local(SpeechModelCatalog.All[0].Id);
        await log.RecordAsync(recording, owner, local, new SpeechUsage(2 * HOUR_MS, null, CostSource.Free), CancellationToken.None);

        var view = await GetAsync(Client, "2026-01");

        var row = Rows(view, "Transcription").Single(r => r["detail"]!.GetValue<string>().EndsWith(", on this server"));
        row["audioLabel"]!.GetValue<string>().ShouldBe("2 h 00 min");
        row["costLabel"]!.GetValue<string>().ShouldBe("—");
    }

    private async Task<Guid> OwnerIdAsync(Guid recording)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Recordings.Where(r => r.Id == recording).Select(r => r.UserId).SingleAsync();
    }

    private Task TranscriptionCallAsync(Guid recording, DateTimeOffset at, long audioMs, decimal? cost, bool local, string label)
        => Ai.CallAsync(local ? TranscriptionUsage.SERVER_PROVIDER_ID : _cloud, c =>
        {
            c.RecordingId = recording;
            c.At = at;
            c.Task = LlmTask.Transcription;
            c.InputTokens = 0;
            c.OutputTokens = 0;
            c.AudioMs = audioMs;
            c.ModelId = label;
            c.ModelLabel = label;
            c.ProviderName = local ? "This server" : "Speech cloud";
            c.Where = local ? ModelWhere.Local : ModelWhere.Cloud;
            c.CostUsd = local ? 0m : cost;
            c.CostSource = local ? CostSource.Free : CostSourceOf(cost);
        });

    private static CostSource CostSourceOf(decimal? cost) => cost == null ? CostSource.Unknown : CostSource.Reported;

    private async Task<Guid> RecordingAsync(HttpClient owner)
        => await AiApiTestData.CreateRecordingAsync(owner, $"transcription-usage-{Interlocked.Increment(ref _next)}");

    private static async Task<JsonNode> GetAsync(HttpClient client, string month)
    {
        var response = await client.GetAsync($"/api/settings/usage?month={month}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await AiApiTestData.JsonOf(response))!;
    }

    private static List<JsonNode> Rows(JsonNode view, string label)
        => view["byTask"]!.AsArray().Where(r => r!["label"]!.GetValue<string>() == label).Select(r => r!).ToList();

    private static JsonNode Card(JsonNode view, string title) => view["cards"]!.AsArray().Single(c => c!["title"]!.GetValue<string>() == title)!;
}
