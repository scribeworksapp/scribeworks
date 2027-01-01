using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Tests.Backups.Support;
using ShipLean.Backups;
using ShipLean.Backups.Rules;

namespace ScribeWorks.WebApi.Tests.Backups.Admin;

using static BackupsApi;

// Two admins saving at once. The first save is held between its read of the row and its write while the second one runs
// whole. It is held in the cron rules, which a save asks after it has read and checked the destination.
[TestFixture]
public class BackupsConcurrentSaveTests
{
    private const string NEW_PASSPHRASE = "another long passphrase";

    private const string MOVED = "http://127.0.0.1:9001";

    private const string MOVED_SECRET = "secret-for-the-moved-server";

    [TestCase(true)]
    [TestCase(false)]
    public async Task Save_WhenANewPassphraseMeetsAKeptOne_ShouldStoreTheNewOneUnderItsNumber(bool newOneIsHeld)
    {
        var gate = new Gate();
        using var host = await StartHeldAsync(gate);
        await SaveAsync(host, Folder(host));
        var withNew = Folder(host, NEW_PASSPHRASE);
        var withKept = Folder(host, passphrase: null);
        withKept["keepCount"] = 7;

        var (first, second) = await OverlapAsync(
            host, gate, newOneIsHeld ? withNew : withKept, newOneIsHeld ? withKept : withNew);

        (first.StatusCode, second.StatusCode).ShouldBe((HttpStatusCode.OK, HttpStatusCode.OK));
        var config = await ConfigAsync(host);
        (config.Passphrase, config.PassphraseGeneration).ShouldBe((NEW_PASSPHRASE, 2));
        // The held save lands last, so the row is what it sent.
        config.KeepCount.ShouldBe(newOneIsHeld ? 14 : 7);
    }

    [Test]
    public async Task Save_WhenTheServerMovedSinceTheSecretWasKept_ShouldAskForItAgain()
    {
        var gate = new Gate();
        using var host = await StartHeldAsync(gate);
        await SaveAsync(host, S3());

        var (keeping, moving) = await OverlapAsync(host, gate, S3(secretKey: null, passphrase: null), Moved());

        moving.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await RefusedFieldAsync(keeping)).ShouldBe("secretKey");
        var destination = (await ConfigAsync(host)).Destination.S3!;
        (destination.EndpointUrl, destination.SecretKey).ShouldBe((MOVED, MOVED_SECRET));
    }

    [Test]
    public async Task Save_WhenAKeptSecretLandsWhileTheServerMoves_ShouldStoreTheMoveWhole()
    {
        var gate = new Gate();
        using var host = await StartHeldAsync(gate);
        await SaveAsync(host, S3());

        var (moving, keeping) = await OverlapAsync(host, gate, Moved(), S3(secretKey: null, passphrase: null));

        (moving.StatusCode, keeping.StatusCode).ShouldBe((HttpStatusCode.OK, HttpStatusCode.OK));
        var destination = (await ConfigAsync(host)).Destination.S3!;
        (destination.EndpointUrl, destination.SecretKey).ShouldBe((MOVED, MOVED_SECRET));
    }

    [Test]
    public async Task Save_WhenTwoAreTheFirst_ShouldStoreOneOfThemWhole()
    {
        var gate = new Gate();
        using var host = await StartHeldAsync(gate);

        var (held, other) = await OverlapAsync(host, gate, Folder(host), S3(passphrase: NEW_PASSPHRASE));

        (held.StatusCode, other.StatusCode).ShouldBe((HttpStatusCode.OK, HttpStatusCode.OK));
        var row = await RowAsync(host);
        (row.Provider, row.FolderPath, row.Bucket, row.SealedSecretKey).ShouldBe(("folder", host.DestinationFolder, null, null));
        (await ConfigAsync(host)).Passphrase.ShouldBe(BackupsTestHost.PASSPHRASE);
    }

    private static System.Text.Json.Nodes.JsonObject Moved()
    {
        var request = S3(MOVED_SECRET, passphrase: null);
        request["endpointUrl"] = MOVED;
        return request;
    }

    private static Task<BackupsTestHost> StartHeldAsync(Gate gate) => StartAsync(configureServices: services =>
    {
        services.RemoveAll<BackupSettingsRules>();
        services.AddSingleton(provider => new BackupSettingsRules(new HeldCron(provider.GetRequiredService<IBackupCron>(), gate)));
    });

    // Sends held, waits for it to reach the gate, sends other to its end, then lets held go.
    private static async Task<(HttpResponseMessage Held, HttpResponseMessage Other)> OverlapAsync(
        BackupsTestHost host, Gate gate, System.Text.Json.Nodes.JsonObject held, System.Text.Json.Nodes.JsonObject other)
    {
        gate.Arm();
        var waiting = Task.Run(() => PutAsync(host, held));
        gate.Reached.Wait(TimeSpan.FromSeconds(30)).ShouldBeTrue("the first save never reached the gate");
        var through = await PutAsync(host, other);
        gate.Open.Set();
        return (await waiting, through);
    }

    private static async Task<BackupConfig> ConfigAsync(BackupsTestHost host) =>
        (await host.Services.GetRequiredService<IBackupConfigReader>().ReadAsync(CancellationToken.None))!;

    // Holds the first caller after Arm, once.
    private sealed class Gate
    {
        private int _armed;

        public ManualResetEventSlim Reached { get; } = new();

        public ManualResetEventSlim Open { get; } = new();

        public void Arm() => _armed = 1;

        public void Pass()
        {
            if (Interlocked.Exchange(ref _armed, 0) == 0)
            {
                return;
            }
            Reached.Set();
            if (!Open.Wait(TimeSpan.FromSeconds(30)))
            {
                throw new TimeoutException("The gate was never opened.");
            }
        }
    }

    private sealed class HeldCron(IBackupCron inner, Gate gate) : IBackupCron
    {
        public BackupCronPreview Preview(string cron, DateTimeOffset from, int count = 5) => inner.Preview(cron, from, count);

        public DateTimeOffset? Next(string cron, DateTimeOffset after) => inner.Next(cron, after);

        public string? Validate(string cron)
        {
            gate.Pass();
            return inner.Validate(cron);
        }
    }
}
