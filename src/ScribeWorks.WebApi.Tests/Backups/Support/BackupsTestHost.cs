using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Tests.Auth;
using ShipLean.Backups;
using ShipLean.Backups.Testing.Copying;
using ShipLean.Backups.Testing.Runs;

namespace ScribeWorks.WebApi.Tests.Backups.Support;

// The one way to run a backup in a test: an app of its own with the package's doubles for the run log, the settings and the
// database, each of which can be left real, and a folder destination in a temporary folder. The lock, the cipher, the job,
// the folder destination, the sign-in keys folder and the audio source are always the app's. Audio is kept in BlobFolder.
// With the real settings, save them through Client with DestinationFolder as the folder and PASSPHRASE as the passphrase.
public sealed class BackupsTestHost : IDisposable
{
    public const string ADMIN_EMAIL = "admin@example.test";

    public const string PASSPHRASE = "correct horse battery staple";

    private static readonly TimeSpan DEADLINE = TimeSpan.FromSeconds(30);

    private readonly InMemoryBackupRunStore? _runs;
    private readonly SettableBackupConfigReader? _config;
    private readonly FakeBackupDatabase? _database;

    private BackupsTestHost(BackupParts real, Dictionary<string, string?>? extraConfig, Action<IServiceCollection>? configureServices)
    {
        DbPath = TestAppFactory.NewDatabasePath();
        var root = Path.GetDirectoryName(DbPath)!;
        BlobFolder = Directory.CreateDirectory(Path.Combine(root, "blobs")).FullName;
        DestinationFolder = Directory.CreateDirectory(Path.Combine(root, "destination")).FullName;
        _runs = real.HasFlag(BackupParts.RunStore) ? null : new InMemoryBackupRunStore();
        _config = real.HasFlag(BackupParts.ConfigReader) ? null : new SettableBackupConfigReader { Config = FolderConfig() };
        _database = real.HasFlag(BackupParts.Database) ? null : new FakeBackupDatabase();

        var settings = new Dictionary<string, string?>(extraConfig ?? []);
        settings.TryAdd(FileBlobStore.BLOB_PATH_SETTING, BlobFolder);
        Factory = TestAppFactory.Create(DbPath, ADMIN_EMAIL, Clock, settings, configureServices: services =>
        {
            Swap<IBackupRunStore>(services, _runs);
            Swap<IBackupConfigReader>(services, _config);
            Swap<IBackupDatabase>(services, _database);
            configureServices?.Invoke(services);
        });
    }

    public FakeTimeProvider Clock { get; } = new(new DateTimeOffset(2027, 1, 1, 9, 0, 0, TimeSpan.Zero));

    public string DbPath { get; }

    public string BlobFolder { get; }

    public string DestinationFolder { get; }

    public WebApplicationFactory<ApiMarker> Factory { get; }

    public IServiceProvider Services => Factory.Services;

    // Signed in as the bootstrap admin.
    public HttpClient Client { get; private set; } = null!;

    // Each throws when its part was left real, so that a test can't set up a double nothing reads.
    public InMemoryBackupRunStore FakeRuns => _runs ?? throw LeftReal(BackupParts.RunStore);

    public SettableBackupConfigReader FakeConfig => _config ?? throw LeftReal(BackupParts.ConfigReader);

    public FakeBackupDatabase FakeDatabase => _database ?? throw LeftReal(BackupParts.Database);

    public static async Task<BackupsTestHost> StartAsync(
        BackupParts real = BackupParts.None,
        Dictionary<string, string?>? extraConfig = null,
        Action<IServiceCollection>? configureServices = null)
    {
        var host = new BackupsTestHost(real, extraConfig, configureServices);
        try
        {
            var admin = await new TestUsers(host.Services, ADMIN_EMAIL).AdminAsync();
            host.Client = host.Factory.CreateClient();
            host.Client.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, admin);
            return host;
        }
        catch
        {
            host.Dispose();
            throw;
        }
    }

    // What the settable config holds from the start.
    public BackupConfig FolderConfig() => new(
        true,
        new BackupDestinationConfig(BackupDestinationConfig.FolderProvider, null, new FolderDestinationConfig(DestinationFolder)),
        "0 2 * * *",
        14,
        true,
        PASSPHRASE,
        1,
        Clock.GetUtcNow());

    // Asks for a run and returns its row once it has ended, succeeded or failed, and the lock is free for the next one.
    // The clock stands still: advance it between two runs.
    public async Task<BackupRun> RunAsync()
    {
        var result = await Services.GetRequiredService<IBackupTrigger>()
            .RequestAsync(BackupTriggerKind.Manual, ADMIN_EMAIL, null, CancellationToken.None);
        var started = result.Run ?? throw new InvalidOperationException($"The run was refused: {result.Refusal}.");
        await WaitUntilIdleAsync();
        return (await Services.GetRequiredService<IBackupRunStore>().RecentAsync(100, CancellationToken.None))
            .Single(r => r.Id == started.Id);
    }

    // Returns once no run is Running and the lock is free, such as after a run the API started. Throws TimeoutException on
    // its deadline.
    public async Task WaitUntilIdleAsync()
    {
        using var deadline = new CancellationTokenSource(DEADLINE);
        var runs = Services.GetRequiredService<IBackupRunStore>();
        var backupLock = Services.GetRequiredService<IBackupLock>();
        var newest = "no run";
        var held = false;
        try
        {
            while (true)
            {
                var recent = await runs.RecentAsync(100, deadline.Token);
                newest = recent.Count == 0 ? "no run" : $"run {recent[0].Id} {recent[0].State}";
                held = await backupLock.IsHeldAsync(deadline.Token);
                if (!held && recent.All(r => r.State != BackupRunState.Running))
                {
                    return;
                }

                await Task.Delay(TimeSpan.FromMilliseconds(20), deadline.Token);
            }
        }
        catch (OperationCanceledException cancelled) when (deadline.IsCancellationRequested)
        {
            throw new TimeoutException(
                $"Backups were not idle after {DEADLINE.TotalSeconds} s: newest is {newest}, the lock is {(held ? "held" : "free")}.",
                cancelled);
        }
    }

    // Every object at the destination, as its key, in ordinal order.
    public IReadOnlyList<string> Keys() =>
    [
        .. Directory.EnumerateFiles(DestinationFolder, "*", SearchOption.AllDirectories)
            .Select(path => Path.GetRelativePath(DestinationFolder, path).Replace(Path.DirectorySeparatorChar, '/'))
            .Order(StringComparer.Ordinal),
    ];

    // The plain bytes of one object.
    public async Task<byte[]> DecryptAsync(string key, string passphrase = PASSPHRASE)
    {
        await using var encrypted = File.OpenRead(Path.Combine(DestinationFolder, key));
        using var plain = new MemoryStream();
        await Services.GetRequiredService<IBackupCipher>().DecryptAsync(encrypted, plain, passphrase, CancellationToken.None);
        return plain.ToArray();
    }

    // The bytes of the database copy in a run's object (its DatabaseObjectKey). A run with a folder beside the database is
    // stored as an archive (".tar.slbk"), one without as the bare copy; this reads either.
    public async Task<byte[]> ReadDatabaseAsync(string key, string passphrase = PASSPHRASE)
    {
        if (!key.EndsWith(".tar.slbk", StringComparison.Ordinal))
        {
            return await DecryptAsync(key, passphrase);
        }

        var entries = await ReadArchiveAsync(key, passphrase);
        return entries.Single(entry => entry.Key.StartsWith(BackupArchiveWriter.DatabaseName, StringComparison.Ordinal)).Value;
    }

    // The entries of a run that was stored as an archive (".tar.slbk"), such as "database.dump" and "folders/keys/<name>".
    public async Task<IReadOnlyDictionary<string, byte[]>> ReadArchiveAsync(string key, string passphrase = PASSPHRASE)
    {
        using var archive = new MemoryStream(await DecryptAsync(key, passphrase));
        var entries = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        await foreach (var entry in new BackupArchiveReader(archive).ReadAsync())
        {
            using var content = new MemoryStream();
            await entry.Content.CopyToAsync(content);
            entries.Add(entry.Name, content.ToArray());
        }

        return entries;
    }

    public void Dispose()
    {
        Client?.Dispose();
        Factory.Dispose();
        TestAppFactory.DeleteDatabase(DbPath);
    }

    private static void Swap<TService>(IServiceCollection services, TService? fake)
        where TService : class
    {
        if (fake == null)
        {
            return;
        }

        services.RemoveAll<TService>();
        services.AddSingleton(fake);
    }

    private static InvalidOperationException LeftReal(BackupParts part) => new($"{part} was left real, so there is no double for it.");
}
