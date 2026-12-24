using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Search;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Cleanup;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.Summaries;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.Recordings;

// PUT /api/recordings/{id}/transcript (K7, D19) through HTTP: the phone's new transcript replaces the lines, languages and speakers
// of a recording that is already here, and the summary and clean-up are queued again. The real queues run, without their workers,
// so a queued job stays a row a test can read; the live events and the bus are doubles so a test can see what was sent.
[TestFixture]
public class ReplaceTranscriptTests : SpeakersApiFixture
{
    private const long DURATION_MS = 60_000;

    private readonly FakeLlmSettings _llm = new();
    private readonly CapturingRecordingEvents _events = new();
    private readonly RecordingLiveEvents _live = new();
    private int _next;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.RemoveAll<ILlmSettings>();
        services.AddSingleton<ILlmSettings>(_llm);
        services.RemoveAll<IRecordingEvents>();
        services.AddSingleton<IRecordingEvents>(_events);
        services.RemoveAll<ILiveEvents>();
        services.AddSingleton<ILiveEvents>(_live);
        foreach (var worker in services.Where(d => d.ServiceType == typeof(IHostedService) && (d.ImplementationType == typeof(CleanupWorker) || d.ImplementationType == typeof(SummaryWorker))).ToList())
        {
            services.Remove(worker);
        }
    };

    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig) { ["SCRIBEWORKS_PUBLIC_URL"] = "https://scribe.example.test" };

    private AiKit Ai => new(Factory.Services, Clock);

    private CleanupSeed CleanSeed => new(Factory.Services, Clock);

    private SummarySeed SummarySeed => new(Factory.Services, Clock);

    private SummaryProbe Probe => new(Factory.Services);

    [SetUp]
    public async Task SetUpModels()
    {
        _llm.Setup = FakeLlmSettings.Ready();
        await Ai.SetUpDefaultAsync();
    }

    // The recording's first transcript: four lines of ten seconds, speakers 1 2 1 2, unless a test says otherwise.
    private static readonly (int Start, int End, string Text, int? Speaker)[] OldLines =
    [
        (0, 10_000, "oldzebra opening words", 1),
        (10_000, 20_000, "oldzebra second voice", 2),
        (20_000, 30_000, "oldzebra first again", 1),
        (30_000, 40_000, "oldzebra closing", 2),
    ];

    private async Task<Guid> CreateAsync(bool withBlock = true, string text = "oldzebra")
    {
        var lines = OldLines.Select(l => Line(l.Start, l.End, l.Text.Replace("oldzebra", text), withBlock ? l.Speaker : null, "en")).ToList();
        var body = new JsonObject
        {
            ["sourceKind"] = "mic",
            ["sourceName"] = "Phone",
            ["externalId"] = $"replace-{Interlocked.Increment(ref _next)}",
            ["title"] = "Weekly planning",
            ["recordedAt"] = "2026-12-05T07:15:00+07:00",
            ["durationMs"] = DURATION_MS,
            ["phoneName"] = "Pixel 9",
            ["language"] = "en",
            ["engine"] = "whisper-small",
            ["bookmarksMs"] = new JsonArray(4_000, 25_000),
            ["segments"] = new JsonArray(lines.ToArray()),
        };
        if (withBlock)
        {
            body["speakers"] = Block(2, OldLines.Select(l => (l.Start, l.End, l.Speaker!.Value)).ToArray());
        }

        var response = await Client.PostAsJsonAsync("/api/recordings", body);
        response.EnsureSuccessStatusCode();
        var id = Guid.Parse((await JsonOf(response))!["id"]!.GetValue<string>());

        // The upload queued a summary and a clean-up, and no worker runs here. A test starts from a recording with neither.
        await InDbAsync(async db =>
        {
            db.Summaries.RemoveRange(await db.Summaries.Where(s => s.RecordingId == id).ToListAsync());
            db.CleanTranscripts.RemoveRange(await db.CleanTranscripts.Where(t => t.RecordingId == id).ToListAsync());
            return await db.SaveChangesAsync();
        });
        return id;
    }

    private static JsonNode Line(int start, int end, string text, int? speaker, string? language = null)
        => new JsonObject { ["startMs"] = start, ["endMs"] = end, ["text"] = text, ["speaker"] = speaker, ["language"] = language };

    private static JsonNode Block(int count, (int Start, int End, int Speaker)[] turns, params (int Number, string Name)[] names)
        => new JsonObject
        {
            ["engine"] = "phone-test",
            ["expected"] = null,
            ["count"] = count,
            ["names"] = new JsonArray(names.Select(n => (JsonNode)new JsonObject { ["number"] = n.Number, ["name"] = n.Name }).ToArray()),
            ["turns"] = new JsonArray(turns.Select(t => (JsonNode)new JsonObject { ["startMs"] = t.Start, ["endMs"] = t.End, ["speaker"] = t.Speaker }).ToArray()),
        };

    // Thai lines cut at other times than the old ones (as a second run of the engine would), speakers 1 1 2 1 1 2; the block's turns
    // follow the lines. Old lines: 0-10 s one, 10-20 s two, 20-30 s one, 30-40 s two.
    private static readonly (int Start, int End, string Text, int Speaker)[] ThaiLines =
    [
        (0, 6_000, "สวัสดีครับ ยินดีต้อนรับ", 1),
        (6_000, 11_000, "วันนี้มีเรื่องต้องคุย", 1),
        (11_000, 19_000, "ขอบคุณมากครับ", 2),
        (19_000, 25_000, "ผมจะเริ่มก่อน", 1),
        (25_000, 31_000, "เริ่มกันเลย", 1),
        (31_000, 42_000, "ตกลงครับ", 2),
    ];

    private static (JsonNode[] Lines, JsonNode Block) ThaiLinesAndBlock(params (int Number, string Name)[] names)
        => (ThaiLines.Select(l => Line(l.Start, l.End, l.Text, l.Speaker, "th")).ToArray(), Block(2, ThaiLines.Select(l => (l.Start, l.End, l.Speaker)).ToArray(), names));

    private static JsonNode[] WithoutSpeakers(IEnumerable<JsonNode> lines)
        => lines.Select(l => Line((int)l["startMs"]!, (int)l["endMs"]!, l["text"]!.GetValue<string>(), null, "th")).ToArray();

    private static JsonObject ReplaceBody(IEnumerable<JsonNode> lines, JsonNode? block = null, bool languages = true)
    {
        var body = new JsonObject
        {
            ["phoneName"] = "Pixel 10",
            ["language"] = "th",
            ["engine"] = "whisper-thai",
            ["transcribedAt"] = "2026-12-06T09:40:00+07:00",
            ["segments"] = new JsonArray(lines.Select(l => l.DeepClone()).ToArray()),
        };
        if (languages)
        {
            body["languages"] = new JsonArray(new JsonObject { ["fromMs"] = 0, ["codes"] = new JsonArray("th") });
        }

        if (block != null)
        {
            body["speakers"] = block.DeepClone();
        }

        return body;
    }

    private Task<HttpResponseMessage> PutAsync(Guid id, JsonNode body, HttpClient? client = null) => (client ?? Client).PutAsJsonAsync($"/api/recordings/{id}/transcript", body);

    private async Task<JsonNode> PageAsync(Guid id)
    {
        var response = await Client.GetAsync($"/api/recordings/{id}");
        response.EnsureSuccessStatusCode();
        return (await JsonOf(response))!;
    }

    private async Task NameAsync(Guid id, int number, string name)
    {
        var speaker = (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == number);
        (await Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{speaker.Id}", new { name })).EnsureSuccessStatusCode();
    }

    private async Task<string[]> NamesOfEffectiveSpeakersAsync(Guid id)
    {
        var read = await ReadSpeakersAsync(id);
        var byNumber = read.Speakers.Where(s => s.RemovedAt == null && s.MergedIntoId == null).ToDictionary(s => s.Number, s => s.Name);
        return read.Segments.Select(s => s.EffectiveNumber is { } n ? byNumber[n] ?? $"Speaker {n}" : "none").ToArray();
    }

    private async Task<T> InDbAsync<T>(Func<AppDbContext, Task<T>> read)
    {
        using var scope = Factory.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private async Task<Guid> AdminIdAsync() => await Probe.UserIdAsync(ADMIN_EMAIL);

    private async Task<int> SearchHitsAsync(string query)
    {
        var userId = await AdminIdAsync();
        using var scope = Factory.Services.CreateScope();
        return (await scope.ServiceProvider.GetRequiredService<ITranscriptSearch>().SearchAsync(userId, query, null, null, null, 20)).Count;
    }

    [Test]
    public async Task Replace_WithThaiLines_ShouldShowTheNewTextOnPageDownloadAndSearch()
    {
        var token = $"zebra{Guid.NewGuid():N}";
        var id = await CreateAsync(text: token);
        (await SearchHitsAsync(token)).ShouldBeGreaterThan(0);
        var (lines, block) = ThaiLinesAndBlock();

        var response = await PutAsync(id, ReplaceBody(lines, block));

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var page = await PageAsync(id);
        page["segments"]!.AsArray().Select(s => s!["text"]!.GetValue<string>()).ShouldBe(ThaiLines.Select(l => l.Text));
        page["language"]!.GetValue<string>().ShouldBe("th");
        page["engine"]!.GetValue<string>().ShouldBe("whisper-thai");
        page["title"]!.GetValue<string>().ShouldBe("Weekly planning");
        var download = await (await Client.GetAsync($"/api/recordings/{id}/transcript?format=txt")).Content.ReadAsStringAsync();
        ThaiLines.ShouldAllBe(l => download.Contains(l.Text, StringComparison.Ordinal));
        download.ShouldNotContain(token);
        (await SearchHitsAsync(token)).ShouldBe(0);
        (await SearchHitsAsync("ขอบคุณมากครับ")).ShouldBeGreaterThan(0);

        var stored = await InDbAsync(db => db.Recordings.AsNoTracking().SingleAsync(r => r.Id == id));
        stored.Language.ShouldBe("th");
        stored.Languages!.Select(s => s.Codes.Single()).ShouldBe(["th"]);
        stored.PhoneName.ShouldBe("Pixel 10");
        stored.TranscribedAt.ShouldBe(DateTimeOffset.Parse("2026-12-06T09:40:00+07:00", System.Globalization.CultureInfo.InvariantCulture));
        stored.Words.ShouldBeGreaterThan(0);
        stored.BookmarksMs.ShouldBe([4_000L, 25_000L]);
        stored.UploadedAt.ShouldBe(Clock.GetUtcNow());
        var lineLanguages = await InDbAsync(db => db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id).OrderBy(s => s.Index).Select(s => s.Language).ToListAsync());
        lineLanguages.ShouldAllBe(l => l == "th");
    }

    [Test]
    public async Task Replace_WithABlock_ShouldKeepNamesTypedForTwoSpeakersWhenLinesAreCutAtOtherTimes()
    {
        var id = await CreateAsync();
        await NameAsync(id, 1, "Ana Typed");
        await NameAsync(id, 2, "Ben Typed");
        var (lines, block) = ThaiLinesAndBlock();

        (await PutAsync(id, ReplaceBody(lines, block))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await NamesOfEffectiveSpeakersAsync(id)).ShouldBe(["Ana Typed", "Ana Typed", "Ben Typed", "Ana Typed", "Ana Typed", "Ben Typed"]);
        var read = await ReadSpeakersAsync(id);
        read.Speakers.Where(s => s.RemovedAt == null).Select(s => s.Name).Order().ShouldBe(["Ana Typed", "Ben Typed"]);
    }

    [Test]
    public async Task Replace_WithABlock_ShouldLetTheNamesTheNewBlockCarryFillSpeakersWithNone()
    {
        var id = await CreateAsync();
        await NameAsync(id, 1, "Ana Typed");
        var (lines, block) = ThaiLinesAndBlock((1, "Phone Ana"), (2, "Phone Ben"));

        (await PutAsync(id, ReplaceBody(lines, block))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await NamesOfEffectiveSpeakersAsync(id)).ShouldBe(["Ana Typed", "Ana Typed", "Phone Ben", "Ana Typed", "Ana Typed", "Phone Ben"]);
    }

    [Test]
    public async Task Replace_WithoutABlock_ShouldKeepNamesAndPutNewLinesOnTheSpeakersByTime()
    {
        var id = await CreateAsync();
        await NameAsync(id, 1, "Ana Typed");
        await NameAsync(id, 2, "Ben Typed");
        var (lines, _) = ThaiLinesAndBlock();
        var noSpeakers = WithoutSpeakers(lines);

        (await PutAsync(id, ReplaceBody(noSpeakers))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        // The stored turns say 0-10 s one, 10-20 s two, 20-30 s one, 30-40 s two: the new lines 0-12, 12-33 and 33-45 s take
        // the speaker that talks most of their time.
        (await NamesOfEffectiveSpeakersAsync(id)).ShouldBe(["Ana Typed", "Ana Typed", "Ben Typed", "Ana Typed", "Ana Typed", "Ben Typed"]);
        (await ReadSpeakersAsync(id)).Speakers.Count(s => s.RemovedAt == null).ShouldBe(2);
    }

    [Test]
    public async Task Replace_WhenARecordingHasNoSpeakers_ShouldLeaveSpeakersAlone()
    {
        var id = await CreateAsync(withBlock: false);
        var (lines, _) = ThaiLinesAndBlock();
        var noSpeakers = WithoutSpeakers(lines);

        (await PutAsync(id, ReplaceBody(noSpeakers))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var read = await ReadSpeakersAsync(id);
        read.Speakers.ShouldBeEmpty();
        read.Segments.ShouldAllBe(s => s.EffectiveNumber == null);
    }

    [Test]
    public async Task Replace_WithABlock_ShouldKeepALineMovedByHandWithItsSpeaker()
    {
        var id = await CreateAsync();
        await NameAsync(id, 1, "Ana Typed");
        await NameAsync(id, 2, "Ben Typed");
        await SetHandSpeakerAsync(id, 1, 1);
        var (lines, block) = ThaiLinesAndBlock();

        (await PutAsync(id, ReplaceBody(lines, block))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        // The new line 11-19 s shares most time with the old line 10-20 s that was moved to Ana, although the phone says Ben.
        var read = await ReadSpeakersAsync(id);
        read.Segments[2].MachineNumber.ShouldBe(2);
        read.Segments[2].HandNumber.ShouldBe(1);
        (await NamesOfEffectiveSpeakersAsync(id)).ShouldBe(["Ana Typed", "Ana Typed", "Ana Typed", "Ana Typed", "Ana Typed", "Ben Typed"]);
    }

    [Test]
    public async Task Replace_WithoutABlock_ShouldKeepALineMovedByHandWithItsSpeaker()
    {
        var id = await CreateAsync();
        await NameAsync(id, 1, "Ana Typed");
        await NameAsync(id, 2, "Ben Typed");
        await SetHandSpeakerAsync(id, 3, 1);
        var (lines, _) = ThaiLinesAndBlock();
        var noSpeakers = WithoutSpeakers(lines);

        (await PutAsync(id, ReplaceBody(noSpeakers))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        // The new line 31-42 s shares most time with the old line 30-40 s that was moved to Ana.
        (await NamesOfEffectiveSpeakersAsync(id)).ShouldBe(["Ana Typed", "Ana Typed", "Ben Typed", "Ana Typed", "Ana Typed", "Ana Typed"]);
    }

    [Test]
    public async Task Replace_WhenANewLineSharesNoTimeWithAnOldOne_ShouldGiveItNoEarlierSpeaker()
    {
        var id = await CreateAsync(withBlock: false);
        await SeedSpeakersAsync(id, (1, "Ana Typed", [0, 1, 2, 3]));
        (await PutAsync(id, ReplaceBody([Line(50_000, 55_000, "ท้ายสุด", null, "th")]))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await NamesOfEffectiveSpeakersAsync(id)).ShouldBe(["none"]);
        (await ReadSpeakersAsync(id)).Speakers.Single().RemovedAt.ShouldBeNull();
    }

    [Test]
    public async Task Replace_WhenTheSummaryFailedHalfWay_ShouldStartFromItsFirstPart()
    {
        var id = await CreateAsync();
        var templateId = Guid.NewGuid();
        await SummarySeed.SummaryAsync(id, new SummarySpec
        {
            State = SummaryState.Failed,
            Error = "The model timed out.",
            TemplateId = templateId,
            TemplateName = "Meeting",
            TemplateVersion = 1,
            PartsDone = 2,
            PartsTotal = 3,
            PartNotes = ["notes of the old part one", "notes of the old part two"],
        });
        var (lines, block) = ThaiLinesAndBlock();

        (await PutAsync(id, ReplaceBody(lines, block))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var snapshot = (await Probe.ReadAsync(id))!;
        snapshot.Parts.ShouldBeEmpty();
        snapshot.Summary.PartsTotal.ShouldBe(0);
        snapshot.Summary.PartsDone.ShouldBe(0);
        snapshot.Summary.State.ShouldBe(SummaryState.Queued);
        snapshot.Summary.RequestedTemplateId.ShouldBe(templateId);
    }

    [Test]
    public async Task Replace_WhenACleanupWasMadeBefore_ShouldHideItAndQueueItAgainInTheSameMode()
    {
        var id = await CreateAsync();
        await CleanSeed.TranscriptAsync(id, CleanTranscriptState.Partial, row => row.Mode = CleanupMode.Polished);
        await CleanSeed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "oldzebra clean one" }, new CleanSegment { Index = 1, Text = "oldzebra clean two" });
        var (lines, block) = ThaiLinesAndBlock();

        (await PutAsync(id, ReplaceBody(lines, block))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await CleanSeed.ReadSegmentsAsync(id)).ShouldBeEmpty();
        var row = (await CleanSeed.ReadAsync(id))!;
        row.State.ShouldBe(CleanTranscriptState.Queued);
        row.RequestedMode.ShouldBe(CleanupMode.Polished);
        row.FailedParts.ShouldBeEmpty();
        var page = await PageAsync(id);
        page["cleanup"]!["segments"].ShouldBeNull();
        page["cleanup"]!["failedParts"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Replace_WhenNoCleanupWasMade_ShouldQueueOneAsAfterAnUpload()
    {
        var id = await CreateAsync();
        (await CleanSeed.ReadAsync(id)).ShouldBeNull();
        var (lines, block) = ThaiLinesAndBlock();

        (await PutAsync(id, ReplaceBody(lines, block))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await CleanSeed.ReadAsync(id))!.Reason.ShouldBe(CleanTranscriptReason.Upload);
    }

    [Test]
    public async Task Replace_WhenASummaryWasMadeBeforeAndAutomaticIsOff_ShouldQueueItWithItsTemplate()
    {
        _llm.Setup = FakeLlmSettings.Default() with { AutoSummarise = false };
        var id = await CreateAsync();
        var templateId = Guid.NewGuid();
        await SummarySeed.SummaryAsync(id, new SummarySpec
        {
            TemplateId = templateId,
            TemplateName = "Meeting",
            TemplateVersion = 1,
            Versions = [new SpecVersion("## Overview\nThe old summary stays readable.")],
        });
        var (lines, block) = ThaiLinesAndBlock();

        (await PutAsync(id, ReplaceBody(lines, block))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var snapshot = (await Probe.ReadAsync(id))!;
        snapshot.Summary.State.ShouldBe(SummaryState.Queued);
        snapshot.Summary.Reason.ShouldBe(SummaryJobReason.Requested);
        snapshot.Summary.RequestedTemplateId.ShouldBe(templateId);
        snapshot.Summary.CurrentVersionNumber.ShouldBe(1);
        snapshot.Current!.Markdown.ShouldContain("The old summary stays readable.");
    }

    [Test]
    public async Task Replace_WhenNoSummaryWasMadeAndAutomaticIsOff_ShouldQueueNone()
    {
        _llm.Setup = FakeLlmSettings.Default() with { AutoSummarise = false };
        var id = await CreateAsync();
        var (lines, block) = ThaiLinesAndBlock();

        (await PutAsync(id, ReplaceBody(lines, block))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await Probe.ReadAsync(id)).ShouldBeNull();
    }

    [TestCase("speakers")]
    [TestCase("cleanup")]
    [TestCase("summary")]
    public async Task Replace_WhileSomethingIsQueuedOrRunning_ShouldAnswer409AndChangeNothing(string busy)
    {
        var id = await CreateAsync();
        switch (busy)
        {
            case "speakers":
                await SetStateAsync(id, SpeakersState.Running, 40);
                break;
            case "cleanup":
                await CleanSeed.TranscriptAsync(id, CleanTranscriptState.Running);
                break;
            default:
                await SummarySeed.SummaryAsync(id, new SummarySpec { State = SummaryState.Summarising, PartsDone = 1, PartsTotal = 3, PartNotes = ["notes"] });
                break;
        }

        var (lines, block) = ThaiLinesAndBlock();
        var response = await PutAsync(id, ReplaceBody(lines, block));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("transcript_busy");
        var page = await PageAsync(id);
        page["segments"]!.AsArray().Select(s => s!["text"]!.GetValue<string>()).ShouldBe(OldLines.Select(l => l.Text));
        page["language"]!.GetValue<string>().ShouldBe("en");
    }

    [Test]
    public async Task Replace_ByAViewerAStrangerOrForADeletedRecording_ShouldAnswer404()
    {
        var id = await CreateAsync();
        var viewer = await TestUsers.ApprovedAsync("replace-viewer@example.test");
        var stranger = await TestUsers.ApprovedAsync("replace-stranger@example.test");
        (await ShareAsync(Client, id, await UserIdOfAsync(Client, viewer))).EnsureSuccessStatusCode();
        var (lines, block) = ThaiLinesAndBlock();
        var body = ReplaceBody(lines, block);

        (await PutAsync(id, body, ClientFor(viewer))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await PutAsync(id, body, ClientFor(stranger))).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await PutAsync(Guid.NewGuid(), body)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Client.DeleteAsync($"/api/recordings/{id}")).EnsureSuccessStatusCode();
        (await PutAsync(id, body)).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        var stored = await InDbAsync(db => db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id).Select(s => s.Text).ToListAsync());
        stored.ShouldBe(OldLines.Select(l => l.Text));
    }

    [Test]
    public async Task Replace_WithBadSpans_ShouldAnswer400AndChangeNothing()
    {
        var id = await CreateAsync();
        await NameAsync(id, 1, "Ana Typed");
        var (lines, block) = ThaiLinesAndBlock();
        var body = ReplaceBody(lines, block);
        body["languages"] = new JsonArray(new JsonObject { ["fromMs"] = 5_000, ["codes"] = new JsonArray("th") });

        var response = await PutAsync(id, body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var page = await PageAsync(id);
        page["segments"]!.AsArray().Select(s => s!["text"]!.GetValue<string>()).ShouldBe(OldLines.Select(l => l.Text));
        page["language"]!.GetValue<string>().ShouldBe("en");
        (await NamesOfEffectiveSpeakersAsync(id)).ShouldBe(["Ana Typed", "Speaker 2", "Ana Typed", "Speaker 2"]);
    }

    [Test]
    public async Task Replace_WithABadSpeakersBlock_ShouldAnswer400AndChangeNothing()
    {
        var id = await CreateAsync();
        var (lines, block) = ThaiLinesAndBlock();
        // The first turn goes last: out of order.
        var turns = block["turns"]!.AsArray();
        var first = turns[0];
        turns.RemoveAt(0);
        turns.Add(first);

        var response = await PutAsync(id, ReplaceBody(lines, block));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await JsonOf(response))!["error"]!.GetValue<string>().ShouldBe("invalid_request");
        (await PageAsync(id))["segments"]!.AsArray().Count.ShouldBe(OldLines.Length);
    }

    [Test]
    public async Task Replace_WithALineSpeakerButNoBlock_ShouldAnswer400AndChangeNothing()
    {
        var id = await CreateAsync();
        var (lines, _) = ThaiLinesAndBlock();

        var response = await PutAsync(id, ReplaceBody(lines));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await PageAsync(id))["segments"]!.AsArray().Count.ShouldBe(OldLines.Length);
    }

    [Test]
    public async Task Replace_WithTheSameBodyTwice_ShouldAnswer204BothTimesAndLeaveTheSamePage()
    {
        var id = await CreateAsync();
        await NameAsync(id, 1, "Ana Typed");
        var (lines, block) = ThaiLinesAndBlock();
        var body = ReplaceBody(lines, block);

        (await PutAsync(id, body)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var first = (await PageAsync(id)).ToJsonString();
        var firstSpeakers = (await ReadSpeakersAsync(id)).Segments.Select(s => s.EffectiveNumber).ToList();
        await ClearJobsAsync(id);
        (await PutAsync(id, body)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await PageAsync(id)).ToJsonString().ShouldBe(first);
        (await ReadSpeakersAsync(id)).Segments.Select(s => s.EffectiveNumber).ToList().ShouldBe(firstSpeakers);
        (await NamesOfEffectiveSpeakersAsync(id)).ShouldBe(["Ana Typed", "Ana Typed", "Speaker 2", "Ana Typed", "Ana Typed", "Speaker 2"]);
    }

    [Test]
    public async Task Replace_WhenDone_ShouldSendTheLiveEventAndRaiseNoWebhookEvent()
    {
        var id = await CreateAsync();
        var raised = _events.All.Count;
        var sent = _live.Sent.Count(s => s.Event is RecordingChanged c && c.RecordingId == id);
        var (lines, block) = ThaiLinesAndBlock();

        (await PutAsync(id, ReplaceBody(lines, block))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        _events.All.Count.ShouldBe(raised);
        _live.Sent.Count(s => s.Event is RecordingChanged c && c.RecordingId == id).ShouldBeGreaterThan(sent);
    }

    // What the first run queued is done by the time the same body comes again.
    private async Task ClearJobsAsync(Guid id)
    {
        await InDbAsync(async db =>
        {
            foreach (var summary in await db.Summaries.Where(s => s.RecordingId == id).ToListAsync())
            {
                summary.State = SummaryState.Ready;
            }

            foreach (var transcript in await db.CleanTranscripts.Where(t => t.RecordingId == id).ToListAsync())
            {
                transcript.State = CleanTranscriptState.Ready;
            }

            return await db.SaveChangesAsync();
        });
    }
}
