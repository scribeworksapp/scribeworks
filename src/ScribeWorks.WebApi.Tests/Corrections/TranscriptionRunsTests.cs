using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Cleanup;
using ScribeWorks.WebApi.Tests.Recordings;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.Summaries;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Corrections;

// Transcription runs (C1, D31, D32) and the seam wiring around Transcribe again, through HTTP. The real queues run, without their
// workers, so a queued job stays a row a test can read.
[TestFixture]
public class TranscriptionRunsTests : RecordingsFixture
{
    private readonly FakeLlmSettings _llm = new();
    private int _next;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.RemoveAll<ILlmSettings>();
        services.AddSingleton<ILlmSettings>(_llm);
        services.RemoveAll<ILiveEvents>();
        services.AddSingleton<ILiveEvents>(new RecordingLiveEvents());
        foreach (var worker in services.Where(d => d.ServiceType == typeof(IHostedService) && (d.ImplementationType == typeof(CleanupWorker) || d.ImplementationType == typeof(SummaryWorker))).ToList())
        {
            services.Remove(worker);
        }
    };

    private AiKit Ai => new(Factory.Services, Clock);

    private CleanupSeed CleanSeed => new(Factory.Services, Clock);

    [SetUp]
    public async Task SetUpModels()
    {
        _llm.Setup = FakeLlmSettings.Ready();
        await Ai.SetUpDefaultAsync();
    }

    private static JsonObject Details(string modelFileVersion, bool vocabularyHints) => new()
    {
        ["modelFileVersion"] = modelFileVersion,
        ["appVersion"] = "1.14.0 (212)",
        ["osVersion"] = "Android 16",
        ["finishedAt"] = "2026-12-05T08:29:00+07:00",
        ["transcribingMs"] = 412_000,
        ["heatPauses"] = 2,
        ["batteryPauses"] = 1,
        ["vocabularyHints"] = vocabularyHints,
    };

    private async Task<Guid> CreateWithRunAsync(JsonObject? details)
    {
        var body = new JsonObject
        {
            ["sourceKind"] = "mic",
            ["sourceName"] = "Phone",
            ["externalId"] = $"runs-{Interlocked.Increment(ref _next)}",
            ["title"] = "Weekly planning",
            ["recordedAt"] = "2026-12-05T07:15:00+07:00",
            ["durationMs"] = 60_000,
            ["phoneName"] = "Pixel 9",
            ["language"] = "en",
            ["engine"] = "whisper-small",
            ["segments"] = Lines("first line", "second line"),
        };
        if (details != null)
        {
            body["transcription"] = details;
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

    private static JsonArray Lines(params string[] texts)
        => new(texts.Select((t, i) => (JsonNode)new JsonObject { ["startMs"] = i * 1000, ["endMs"] = (i + 1) * 1000, ["text"] = t }).ToArray());

    private Task<HttpResponseMessage> ReplaceAsync(Guid id, JsonObject? details, CancellationToken cancellationToken = default)
    {
        var body = new JsonObject
        {
            ["phoneName"] = "Pixel 10",
            ["language"] = "en",
            ["engine"] = "whisper-medium",
            ["transcribedAt"] = "2026-12-06T09:40:00+07:00",
            ["segments"] = Lines("first line again", "second line again"),
        };
        if (details != null)
        {
            body["transcription"] = details;
        }

        return Client.PutAsJsonAsync($"/api/recordings/{id}/transcript", body, cancellationToken);
    }

    private async Task<T> InDbAsync<T>(Func<AppDbContext, Task<T>> read)
    {
        using var scope = Factory.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    private Task<List<TranscriptionRun>> RunsAsync(Guid id)
        => InDbAsync(db => db.TranscriptionRuns.AsNoTracking().Where(r => r.RecordingId == id).OrderBy(r => r.CreatedAt).ToListAsync());

    [Test]
    public async Task Create_WhenTranscriptionDetailsSent_ShouldStoreUploadRun()
    {
        var id = await CreateWithRunAsync(Details("small.en-q5_1@2026-03", vocabularyHints: true));

        var run = (await RunsAsync(id)).ShouldHaveSingleItem();
        run.Source.ShouldBe(TranscriptionRunSource.Upload);
        run.Engine.ShouldBe("whisper-small");
        run.PhoneName.ShouldBe("Pixel 9");
        run.ModelFileVersion.ShouldBe("small.en-q5_1@2026-03");
        run.AppVersion.ShouldBe("1.14.0 (212)");
        run.OsVersion.ShouldBe("Android 16");
        run.FinishedAt.ShouldBe(DateTimeOffset.Parse("2026-12-05T08:29:00+07:00", System.Globalization.CultureInfo.InvariantCulture));
        run.TranscribingMs.ShouldBe(412_000);
        run.HeatPauses.ShouldBe(2);
        run.BatteryPauses.ShouldBe(1);
        run.VocabularyHints.ShouldBe(true);
        run.CreatedAt.ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task Create_WhenNoDetailsSent_ShouldStillStoreUploadRunWithEngineAndPhone()
    {
        var id = await CreateWithRunAsync(null);

        var run = (await RunsAsync(id)).ShouldHaveSingleItem();
        run.Source.ShouldBe(TranscriptionRunSource.Upload);
        run.Engine.ShouldBe("whisper-small");
        run.ModelFileVersion.ShouldBeNull();
        run.VocabularyHints.ShouldBeNull();
    }

    [Test]
    public async Task ReplaceTranscript_ShouldAddAgainRunAndKeepEarlierRun()
    {
        var id = await CreateWithRunAsync(Details("small.en-q5_1@2026-03", vocabularyHints: false));
        Clock.Advance(TimeSpan.FromHours(1));

        (await ReplaceAsync(id, Details("medium.en-q5_0@2026-05", vocabularyHints: true))).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var runs = await RunsAsync(id);
        runs.Select(r => r.Source).ShouldBe([TranscriptionRunSource.Upload, TranscriptionRunSource.Again]);
        runs[0].Engine.ShouldBe("whisper-small");
        runs[0].ModelFileVersion.ShouldBe("small.en-q5_1@2026-03");
        runs[0].VocabularyHints.ShouldBe(false);
        runs[1].Engine.ShouldBe("whisper-medium");
        runs[1].PhoneName.ShouldBe("Pixel 10");
        runs[1].ModelFileVersion.ShouldBe("medium.en-q5_0@2026-05");
        runs[1].VocabularyHints.ShouldBe(true);
        using var scope = Factory.Services.CreateScope();
        (await scope.ServiceProvider.GetRequiredService<ITranscriptionRuns>().LatestAsync(id))!.Id.ShouldBe(runs[1].Id);
    }

    [Test]
    public async Task ReplaceTranscript_WithCleanup_ShouldQueueAgainWithoutHanging()
    {
        var id = await CreateWithRunAsync(null);
        await CleanSeed.TranscriptAsync(id, CleanTranscriptState.Ready);
        await CleanSeed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "first line" }, new CleanSegment { Index = 1, Text = "second line" });

        // A replace that holds the rows lock while it queues clean-up never answers; the token turns that into a failure.
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        var response = await ReplaceAsync(id, null, timeout.Token);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await CleanSeed.ReadAsync(id))!.State.ShouldBe(CleanTranscriptState.Queued);
        var work = Factory.Services.GetRequiredService<CleanupWork>();
        (await work.RowsLock.WaitAsync(TimeSpan.FromSeconds(5))).ShouldBeTrue("the replace left the clean-up rows lock taken");
        work.RowsLock.Release();
    }

    [Test]
    public async Task CorrectionsSeed_ShouldSetBothLinesAndAddOneRow()
    {
        var id = await CreateWithRunAsync(null);
        await CleanSeed.TranscriptAsync(id, CleanTranscriptState.Ready);
        await CleanSeed.SegmentsAsync(id, new CleanSegment { Index = 0, Text = "First line." }, new CleanSegment { Index = 1, Text = "Second line." });
        var row = new TranscriptCorrection { SegmentIndex = 1, CharStart = 0, RawBefore = "second", RawAfter = "2nd", CleanBefore = "Second", CleanAfter = "2nd", StartMs = 1000, EndMs = 2000 };

        await CorrectionsSeed.AddAsync(Factory.Services, id, row, "2nd line", "2nd line.");

        var stored = await InDbAsync(async db => (
            Raw: await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id).OrderBy(s => s.Index).Select(s => s.Text).ToListAsync(),
            Clean: await db.CleanSegments.AsNoTracking().Where(s => s.RecordingId == id).OrderBy(s => s.Index).Select(s => s.Text).ToListAsync(),
            Rows: await db.TranscriptCorrections.AsNoTracking().Where(c => c.RecordingId == id).ToListAsync(),
            Run: await db.TranscriptionRuns.AsNoTracking().Where(r => r.RecordingId == id).Select(r => r.Id).SingleAsync()));
        stored.Raw.ShouldBe(["first line", "2nd line"]);
        stored.Clean.ShouldBe(["First line.", "2nd line."]);
        var saved = stored.Rows.ShouldHaveSingleItem();
        saved.RawAfter.ShouldBe("2nd");
        saved.State.ShouldBe(CorrectionState.Applied);
        saved.TranscriptionRunId.ShouldBe(stored.Run);
    }

    [Test]
    public async Task CorrectionsSeed_WhenJoined_ShouldSetImproveTranscriptionSince()
    {
        await CorrectionsSeed.JoinAsync(Factory.Services, ADMIN_EMAIL);

        var since = await InDbAsync(db => db.Users.AsNoTracking().Where(u => u.Email == ADMIN_EMAIL).Select(u => u.ImproveTranscriptionSince).SingleAsync());
        since.ShouldBe(Clock.GetUtcNow());
    }
}

// The migration test (the documented exception to API-only tests): every recording that was there before runs were kept gets one
// backfill run from its engine, phone name and transcribed-at.
[TestFixture]
public class TranscriptCorrectionsMigrationTests
{
    private const string BEFORE_SQLITE = "20261212074807_RecordingLanguages";
    private const string BEFORE_POSTGRES = "20261212074826_RecordingLanguages";

    [Test]
    public async Task Migration_ShouldBackfillOneRunPerExistingRecording()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite($"Data Source={dbPath}").Options;
            await using var db = new AppDbContext(options);
            await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE_SQLITE);
            var userId = Guid.NewGuid();
            var transcribed = Guid.NewGuid();
            var untranscribed = Guid.NewGuid();
            var transcribedTicks = new DateTimeOffset(2026, 12, 5, 8, 29, 0, TimeSpan.Zero).UtcTicks;
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','A','Approved',0,0);
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","Engine","PhoneName","TranscribedAt")
                    VALUES ({transcribed},{userId},'Plaud','Pin','x','T',0,0,1,0,5,'whisper-small','Pixel 9',{transcribedTicks});
                INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","Engine","PhoneName","TranscribedAt")
                    VALUES ({untranscribed},{userId},'Plaud','Pin','y','T',0,0,1,0,7,NULL,NULL,NULL);
                """);

            await db.Database.MigrateAsync();

            var runs = await db.TranscriptionRuns.AsNoTracking().OrderBy(r => r.RecordingId).ToListAsync();
            runs.Count.ShouldBe(2);
            runs.ShouldAllBe(r => r.Source == TranscriptionRunSource.Backfill);
            var first = runs.Single(r => r.RecordingId == transcribed);
            first.Engine.ShouldBe("whisper-small");
            first.PhoneName.ShouldBe("Pixel 9");
            first.CreatedAt.UtcTicks.ShouldBe(transcribedTicks);
            var second = runs.Single(r => r.RecordingId == untranscribed);
            second.Engine.ShouldBeNull();
            second.CreatedAt.UtcTicks.ShouldBe(7);
            (await db.ServerSettings.AsNoTracking().SingleAsync()).ImproveTranscriptionEnabled.ShouldBeTrue();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    [RequiresTestPostgres]
    public async Task Migration_OnPostgres_ShouldBackfillOneRunPerExistingRecording()
    {
        var connection = TestPostgresDatabases.CreateEmpty();
        var options = new DbContextOptionsBuilder<PostgresAppDbContext>()
            .UseNpgsql(connection, npgsql => npgsql.MigrationsAssembly(typeof(PostgresAppDbContext).Assembly.GetName().Name))
            .Options;
        await using var db = new PostgresAppDbContext(options);
        await db.Database.GetService<IMigrator>().MigrateAsync(BEFORE_POSTGRES);
        var userId = Guid.NewGuid();
        var recordingId = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO "Users" ("Id","Email","Name","State","IsAdmin","CreatedAt") VALUES ({userId},'a@example.test','A','Approved',false,0);
            INSERT INTO "Recordings" ("Id","UserId","SourceKind","SourceName","ExternalId","Title","RecordedAt","RecordedOffsetMinutes","DurationMs","Words","UploadedAt","Engine","PhoneName")
                VALUES ({recordingId},{userId},'Plaud','Pin','x','T',0,0,1,0,5,'whisper-small','Pixel 9');
            """);

        await db.Database.MigrateAsync();

        var run = await db.TranscriptionRuns.AsNoTracking().SingleAsync();
        run.RecordingId.ShouldBe(recordingId);
        run.Source.ShouldBe(TranscriptionRunSource.Backfill);
        run.Engine.ShouldBe("whisper-small");
        run.CreatedAt.UtcTicks.ShouldBe(5);
    }
}
