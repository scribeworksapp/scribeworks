using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Support;
using ShipLean.Backups;
using ShipLean.Backups.Locking;

namespace ScribeWorks.WebApi.Tests.Backups.Admin;

using static BackupsApi;

// One test per status, the coverage lines and the history rows. Runs are written to the package's run store by hand.
[TestFixture]
public class BackupsPageTests
{
    private const string STOPPED = "The server stopped during this backup.";

    private const string ERROR = "Folder write failed.";

    [Test]
    public async Task Page_WhenNothingIsSaved_ShouldHoldTheSuggestions()
    {
        using var host = await StartAsync();

        var page = await PageAsync(host);

        ContractShape.AssertMatches(page, "backups/page-not-set-up.json");
        Status(page, "kind").ShouldBe("notSetUp");
        page["status"]!["canRun"]!.GetValue<bool>().ShouldBeFalse();
        var expected = Golden.Load("backups/page-not-set-up.json")["settings"];
        JsonNode.DeepEquals(page["settings"], expected).ShouldBeTrue(page.ToJsonString());
        page["history"]!.AsArray().ShouldBeEmpty();
        page["schedule"]!["nextRuns"]!.AsArray().Count.ShouldBe(3);
    }

    [Test]
    public async Task Page_WhenSavedAndNeverRun_ShouldSayWhenTheFirstOneRuns()
    {
        using var host = await StartAsync();

        var page = await SaveAsync(host, Folder(host));

        Status(page, "kind").ShouldBe("neverRun");
        Status(page, "text").ShouldBe("The first backup runs 2 Jan 2027, 02:00 UTC.");
    }

    [Test]
    public async Task Page_WhenTheScheduleIsOff_ShouldListNoNextRuns()
    {
        using var host = await StartAsync();
        var request = Folder(host);
        request["enabled"] = false;

        var page = await SaveAsync(host, request);

        page["schedule"]!["description"]!.GetValue<string>().ShouldBe("At 02:00");
        page["schedule"]!["nextRuns"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Page_WhenARunHoldsTheLock_ShouldShowItRunning()
    {
        using var host = await StartAsync();
        await SaveAsync(host, Folder(host));
        await AddRunAsync(host);
        await using var lease = await host.Services.GetRequiredService<IBackupLock>().TryTakeAsync(CancellationToken.None);

        var page = await PageAsync(host);

        Status(page, "kind").ShouldBe("running");
        Status(page, "text").ShouldBe("Started 1 Jan 2027, 09:00 UTC by Sam Lee.");
        Row(page, 0, "state").ShouldBe("running");
        Row(page, 0, "tookLabel").ShouldBe("—");
        ContractShape.AssertMatches(page, "backups/page-running.json");
    }

    [Test]
    public async Task Page_WhenARunningRowHasAFreeLock_ShouldShowAStoppedRun()
    {
        using var host = await StartAsync();
        await SaveAsync(host, Folder(host));
        await AddRunAsync(host);

        var page = await PageAsync(host);

        Status(page, "kind").ShouldBe("failing");
        Status(page, "text").ShouldBe($"1 Jan 2027, 09:00 UTC: {STOPPED} No good backup yet.");
        Row(page, 0, "state").ShouldBe("failed");
        Row(page, 0, "note").ShouldBe(STOPPED);
    }

    [Test]
    public async Task Page_WhenTheLastRunFailed_ShouldShowItsErrorAndTheLastGoodOne()
    {
        using var host = await StartAsync();
        await SaveAsync(host, Folder(host));
        await SucceedAsync(host, await AddRunAsync(host), missing: 1);
        host.Clock.Advance(TimeSpan.FromMinutes(2));
        await FailAsync(host, await AddRunAsync(host));

        var page = await PageAsync(host);

        Status(page, "kind").ShouldBe("failing");
        Status(page, "text").ShouldBe($"1 Jan 2027, 09:02 UTC: {ERROR} Last good backup 1 Jan 2027, 09:00 UTC.");
        Row(page, 0, "note").ShouldBe(ERROR);
        Row(page, 1, "note").ShouldBe("1 recording had no audio file on the server. file.tar.slbk");
        Row(page, 1, "databaseLabel").ShouldBe("48.0 MB");
        Row(page, 1, "audioLabel").ShouldBe("6 files, 182.0 MB");
        ContractShape.AssertMatches(page, "backups/page-running.json");
    }

    [Test]
    public async Task Page_WhenADueBackupNeverRan_ShouldBeOverdue()
    {
        using var host = await StartAsync();
        await SaveAsync(host, Folder(host));
        await ChangeRowAsync(host, row => row.UpdatedAt -= TimeSpan.FromDays(3));

        var page = await PageAsync(host);

        Status(page, "kind").ShouldBe("overdue");
        Status(page, "label").ShouldBe("Overdue");
    }

    [Test]
    public async Task Page_WhenADueBackupNeverRanAfterAGoodOne_ShouldNameTheGoodOne()
    {
        using var host = await StartAsync();
        await SaveAsync(host, Folder(host));
        await SucceedAsync(host, await AddRunAsync(host));
        await ChangeRowAsync(host, row => row.UpdatedAt -= TimeSpan.FromDays(3));
        host.Clock.Advance(TimeSpan.FromDays(2));

        var page = await PageAsync(host);

        Status(page, "kind").ShouldBe("overdue");
        Status(page, "text").ShouldBe("A scheduled backup didn't run. Last good backup 1 Jan 2027, 09:00 UTC.");
    }

    [Test]
    public async Task Page_WhenHealthyWithTheScheduleOff_ShouldSaySo()
    {
        using var host = await StartAsync();
        var request = Folder(host);
        request["enabled"] = false;
        await SaveAsync(host, request);
        await SucceedAsync(host, await AddRunAsync(host));

        var page = await PageAsync(host);

        Status(page, "kind").ShouldBe("ok");
        Status(page, "text").ShouldBe("Last backup 1 Jan 2027, 09:00 UTC. The schedule is off.");
    }

    [Test]
    public async Task Page_WhenTheRunStoreIsTheAppsOwn_ShouldShowItsRuns()
    {
        using var host = await BackupsTestHost.StartAsync(BackupParts.ConfigReader | BackupParts.RunStore);
        await SaveAsync(host, Folder(host));
        await host.RunAsync();
        host.Clock.Advance(TimeSpan.FromMinutes(1));
        var runs = host.Services.GetRequiredService<IBackupRunStore>();
        var abandoned = new BackupRun(
            Guid.NewGuid(), BackupTriggerKind.Manual, BackupRunState.Running, null, host.Clock.GetUtcNow(), null, "Sam Lee", 1,
            null, null, null, null, null, null, null, "test", "there");
        (await runs.TryAddRunningAsync(abandoned, CancellationToken.None)).ShouldBeNull();

        var page = await PageAsync(host);

        Status(page, "kind").ShouldBe("failing");
        Status(page, "text").ShouldBe($"1 Jan 2027, 09:01 UTC: {STOPPED} Last good backup 1 Jan 2027, 09:00 UTC.");
        Row(page, 0, "state").ShouldBe("failed");
        Row(page, 1, "state").ShouldBe("succeeded");
        Row(page, 1, "startedLabel").ShouldBe("1 Jan 2027, 09:00 UTC");
    }

    [Test]
    public async Task Page_WhenOldRunsWerePruned_ShouldShowRemovedAndKeepAFailureFailed()
    {
        using var host = await StartAsync();
        await SaveAsync(host, Folder(host));
        await SucceedAsync(host, await AddRunAsync(host));
        host.Clock.Advance(TimeSpan.FromMinutes(1));
        var failed = await AddRunAsync(host);
        await host.FakeRuns.RecordDatabaseAsync(failed, "database/failed.tar.slbk", 1, CancellationToken.None);
        await FailAsync(host, failed);
        host.Clock.Advance(TimeSpan.FromMinutes(1));
        await SucceedAsync(host, await AddRunAsync(host));
        var pruned = await host.FakeRuns.ClaimPruneAsync("there", 1, host.Clock.GetUtcNow(), CancellationToken.None);
        pruned.Count.ShouldBe(2);

        var page = await PageAsync(host);

        Status(page, "kind").ShouldBe("ok");
        Row(page, 1, "state").ShouldBe("failed");
        Row(page, 1, "note").ShouldBe(ERROR);
        Row(page, 2, "state").ShouldBe("removed");
        Row(page, 2, "stateLabel").ShouldBe("Removed");
        Row(page, 2, "note").ShouldBe("Removed to make room for newer backups.");
    }

    [Test]
    public async Task Page_WhenASavedValueCannotBeOpened_ShouldBeUnreadableUntilSavedAgain()
    {
        using var host = await StartAsync();
        await SaveAsync(host, S3());
        await ChangeRowAsync(host, row => (row.SealedPassphrase, row.SealedSecretKey) = ("from-other-keys", "from-other-keys"));

        var page = await PageAsync(host);

        Status(page, "kind").ShouldBe("unreadable");
        page["settings"]!["hasSecretKey"]!.GetValue<bool>().ShouldBeFalse();
        (await host.Services.GetRequiredService<IBackupConfigReader>().ReadAsync(CancellationToken.None)).ShouldBeNull();
        (await RefusedFieldAsync(await PutAsync(host, S3(secretKey: null, passphrase: null)))).ShouldBe("secretKey");
        (await RefusedFieldAsync(await PutAsync(host, S3(passphrase: null)))).ShouldBe("passphrase");
        Status(await SaveAsync(host, S3()), "kind").ShouldBe("neverRun");
    }

    [Test]
    public async Task Page_WhenAudioIsInAFolder_ShouldCountRecordingsThatAreNotDeleted()
    {
        using var host = await StartAsync();
        (await PageAsync(host))["audio"]!["note"]!.GetValue<string>().ShouldBe("There is no audio to copy yet.");
        await AddRecordingAsync(host, 1024, deleted: false);
        await AddRecordingAsync(host, 4096, deleted: true);

        var page = await PageAsync(host);

        Coverage(page, 2).ShouldBe((true, "1 recording, 1.0 KB on this server. When someone deletes a recording, its copy goes at the next backup."));
        page["audio"]!["note"]!.GetValue<string>()
            .ShouldBe("The first backup copies all 1.0 KB and can take hours. Later ones copy only what is new.");
        Coverage(page, 1).Text.ShouldBe(TestPostgresDatabases.IsEnabled
            ? "Stored in the database."
            : "Kept beside the database file. They also open saved AI keys and webhook secrets.");
        var off = Folder(host);
        off["includeAudio"] = false;
        Coverage(await SaveAsync(host, off), 2).ShouldBe((false, "Left out by the switch below."));
    }

    [Test]
    [RequiresTestPostgres]
    public async Task Page_WhenTheDatabaseIsPostgres_ShouldSayTheKeysAreInIt()
    {
        using var host = await StartAsync(new Dictionary<string, string?>
        {
            [DatabaseProviders.ConnectionSetting] = TestPostgresDatabases.CreateEmpty(),
        });

        var page = await PageAsync(host);

        Coverage(page, 1).ShouldBe((true, "Stored in the database."));
    }

    [Test]
    public async Task Page_WhenAudioIsInS3_ShouldSayItIsNotIncluded()
    {
        using var host = await StartWithAudioInS3Async();

        var request = S3();
        request["bucket"] = AUDIO_BUCKET;

        var page = await SaveAsync(host, request);

        Coverage(page, 2).ShouldBe(
            (false, "Audio in your S3 bucket is not included. Protect the bucket itself, for example with versioning."));
        page["audio"]!["inFolder"]!.GetValue<bool>().ShouldBeFalse();
        page["audio"]!["note"].ShouldBeNull();
        ContractShape.AssertMatches(page, "backups/page-s3-audio-failed.json");
    }

    [Test]
    public async Task SchedulePreview_WhenTheCronRunsTooOften_ShouldRefuseItWithNothingElse()
    {
        using var host = await StartAsync();

        var preview = await host.Client.GetFromJsonAsync<JsonNode>($"{API}/schedule-preview?cron={Uri.EscapeDataString("*/10 * * * *")}");

        JsonNode.DeepEquals(preview, Golden.Load("backups/preview-refused.json")).ShouldBeTrue(preview!.ToJsonString());
    }

    private static string Status(JsonNode page, string name) => page["status"]![name]!.GetValue<string>();

    private static string Row(JsonNode page, int index, string name) => page["history"]![index]![name]!.GetValue<string>();

    private static (bool Included, string Text) Coverage(JsonNode page, int index) =>
        (page["coverage"]![index]!["included"]!.GetValue<bool>(), page["coverage"]![index]!["text"]!.GetValue<string>());

    private static async Task<Guid> AddRunAsync(BackupsTestHost host)
    {
        var run = new BackupRun(
            Guid.NewGuid(), BackupTriggerKind.Manual, BackupRunState.Running, null, host.Clock.GetUtcNow(), null, "Sam Lee", 1,
            null, null, null, null, null, null, null, "test", "there");
        (await host.FakeRuns.TryAddRunningAsync(run, CancellationToken.None)).ShouldBeNull();
        return run.Id;
    }

    private static async Task SucceedAsync(BackupsTestHost host, Guid id, int missing = 0)
    {
        const long MEGABYTE = 1024 * 1024;
        await host.FakeRuns.RecordDatabaseAsync(id, "database/file.tar.slbk", 48 * MEGABYTE, CancellationToken.None);
        await host.FakeRuns.SucceedAsync(
            id, new BackupOutcome(6, 182 * MEGABYTE, missing), host.Clock.GetUtcNow(), CancellationToken.None);
    }

    private static Task FailAsync(BackupsTestHost host, Guid id) =>
        host.FakeRuns.FailAsync(id, ERROR, host.Clock.GetUtcNow(), CancellationToken.None);

    private static async Task AddRecordingAsync(BackupsTestHost host, long bytes, bool deleted)
    {
        using var scope = host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var name = Guid.NewGuid().ToString("N");
        db.Recordings.Add(new Recording
        {
            Id = Guid.NewGuid(),
            UserId = db.Users.Select(u => u.Id).First(),
            SourceName = "test",
            ExternalId = name,
            Title = name,
            RecordedAt = host.Clock.GetUtcNow(),
            UploadedAt = host.Clock.GetUtcNow(),
            AudioBlobKey = name,
            AudioBytes = bytes,
            DeletedAt = deleted ? host.Clock.GetUtcNow() : null,
        });
        await db.SaveChangesAsync();
    }
}
