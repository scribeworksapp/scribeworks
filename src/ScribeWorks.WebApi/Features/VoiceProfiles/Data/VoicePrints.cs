using System.Collections.Concurrent;
using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// Protects voice prints at rest, in a key ring of its own (D12). Never the app's default Data Protection provider: on Postgres
// that one keeps its keys in the database, beside the data it would protect. This ring is in the SCRIBEWORKS_VOICE_KEYS_DIR
// folder (a mounted volume) when that is set. Otherwise SQLite uses the "voice-prints" sub-folder of the cookie keys folder,
// with or without a bucket, so prints made there stay readable. Postgres uses the bucket named by
// SCRIBEWORKS_BLOB_S3_CONNECTION, through S3KeyRepository.
//
// On Postgres with neither setting there is no key ring, so IsKeyStoreReady is false and Protect refuses. A store that is chosen
// but can't be used is not ready either: it never falls through to the next one.
//
// Every instance of one server must read the same ring (D36), or a print one instance made is unreadable to another.
// TryUnprotect then answers null rather than throwing. Nothing here ever logs a print or its bytes.
// AG0018 and AG0020 want collections instead of arrays and never null, but a print is a float[] and a stored print a byte[] by
// contract, and "unreadable" is a null print.
#pragma warning disable AG0018, AG0020
[RegisterSingleton]
public sealed partial class VoicePrints(IConfiguration configuration, ILogger<VoicePrints> logger) : IDisposable
{
    public const string KEYS_DIR_SETTING = "SCRIBEWORKS_VOICE_KEYS_DIR";

    public const string APPLICATION_NAME = "scribe-works-voice-prints";

    public const string PURPOSE = "ScribeWorks.VoicePrints.v1";

    // The folder in the sign-in keys folder that SQLite keeps the ring in. The backups check it too.
    public const string SQLITE_SUBFOLDER = "voice-prints";

    // One protector per folder; the folder itself is read from the configuration every time.
    private readonly ConcurrentDictionary<string, IDataProtector> _protectors = new(StringComparer.Ordinal);

    private readonly Lock _bucketLock = new();

    private S3KeyRepository? _bucketKeys;

    private IDataProtector? _bucketProtector;

    public bool IsKeyStoreReady => TryGetProtector() is not null;

    // True when the ring belongs in the S3 bucket, whether or not the bucket can be used.
    public bool UsesBucket => ChooseFolder() is null && !string.IsNullOrWhiteSpace(configuration[BlobStoreSetup.S3_CONNECTION_SETTING]);

    public byte[] Protect(float[] print)
    {
        var protector = TryGetProtector() ?? throw NotReady();
        var raw = new byte[print.Length * sizeof(float)];
        Buffer.BlockCopy(print, 0, raw, 0, raw.Length);
        try
        {
            return protector.Protect(raw);
        }
        finally
        {
            Array.Clear(raw);
        }
    }

    // Throws InvalidOperationException when the store isn't ready, and CryptographicException when the key isn't in the ring or
    // the bytes were changed.
    public float[] Unprotect(byte[] stored)
    {
        var protector = TryGetProtector() ?? throw NotReady();
        var raw = protector.Unprotect(stored);
        try
        {
            if (raw.Length == 0 || raw.Length % sizeof(float) != 0)
            {
                throw new CryptographicException("The stored voice print has an unexpected length.");
            }

            var print = new float[raw.Length / sizeof(float)];
            Buffer.BlockCopy(raw, 0, print, 0, raw.Length);
            return print;
        }
        finally
        {
            Array.Clear(raw);
        }
    }

    // Null, never an exception, when the print can't be read: the store isn't ready, the key isn't in the ring, or the bytes are
    // not what a ring wrote. Logs the reason only.
    public float[]? TryUnprotect(byte[] stored)
    {
        try
        {
            return Unprotect(stored);
        }
        catch (InvalidOperationException)
        {
            LogUnreadable("the key store is not ready");
        }
        catch (CryptographicException)
        {
            LogUnreadable("the key is not in the key ring or the bytes were changed");
        }

        return null;
    }

    // Both prints are L2-normalised, so cosine similarity is the dot product.
    public static double Cosine(float[] a, float[] b)
    {
        if (a.Length != b.Length)
        {
            throw new ArgumentException("Prints of different sizes can't be compared.");
        }

        double sum = 0;
        for (var i = 0; i < a.Length; i++)
        {
            sum += (double)a[i] * b[i];
        }

        return sum;
    }

    // The mean of the prints, scaled to length one.
    public static float[] MeanNormalised(IReadOnlyCollection<float[]> prints)
    {
        if (prints.Count == 0)
        {
            throw new ArgumentException("There is nothing to average.");
        }

        var length = prints.First().Length;
        var sum = new double[length];
        foreach (var print in prints)
        {
            if (print.Length != length)
            {
                throw new ArgumentException("Prints of different sizes can't be averaged.");
            }

            for (var i = 0; i < length; i++)
            {
                sum[i] += print[i];
            }
        }

        var norm = Math.Sqrt(sum.Sum(v => v * v));
        var mean = new float[length];
        for (var i = 0; i < length; i++)
        {
            mean[i] = norm == 0 ? 0f : (float)(sum[i] / norm);
        }

        return mean;
    }

    public void Dispose() => _bucketKeys?.Dispose();

    private IDataProtector? TryGetProtector()
    {
        if (ChooseFolder() is { } folder)
        {
            return TryGetFolderProtector(folder);
        }

        return UsesBucket ? TryGetBucketProtector() : null;
    }

    // Protecting nothing reads the ring and, when it is empty, writes its first key, so it proves the bucket can be used. A
    // failure isn't remembered: the next call tries again.
    private IDataProtector? TryGetBucketProtector()
    {
        lock (_bucketLock)
        {
            if (_bucketProtector is not null)
            {
                return _bucketProtector;
            }

            _bucketKeys ??= new S3KeyRepository(S3BlobConnection.Parse(configuration[BlobStoreSetup.S3_CONNECTION_SETTING]!));
            var services = new ServiceCollection();
            services.AddDataProtection().SetApplicationName(APPLICATION_NAME);
            services.Configure<KeyManagementOptions>(options => options.XmlRepository = _bucketKeys);

            // A small container of its own, as DataProtectionProvider.Create makes for a folder, so the app's ring is never touched.
#pragma warning disable AG0043
            var protector = services.BuildServiceProvider().GetRequiredService<IDataProtectionProvider>().CreateProtector(PURPOSE);
#pragma warning restore AG0043
            try
            {
                protector.Protect([]);
            }
            catch (CryptographicException exception)
            {
                var cause = exception.InnerException ?? exception;
                LogBucketUnusable(cause.GetType().Name, cause.Message);
                return null;
            }

            return _bucketProtector = protector;
        }
    }

    private IDataProtector? TryGetFolderProtector(string folder)
    {
        if (_protectors.TryGetValue(folder, out var known) && Directory.Exists(folder))
        {
            return known;
        }

        try
        {
            Directory.CreateDirectory(folder);
            var probe = Path.Combine(folder, $".write-test-{Guid.NewGuid():N}");
            File.WriteAllBytes(probe, []);
            File.Delete(probe);
            return _protectors.GetOrAdd(folder, path =>
                DataProtectionProvider.Create(new DirectoryInfo(path), builder => builder.SetApplicationName(APPLICATION_NAME)).CreateProtector(PURPOSE));
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or NotSupportedException or ArgumentException)
        {
            LogFolderUnusable(exception.GetType().Name);
            return null;
        }
    }

    private string? ChooseFolder()
    {
        var setting = configuration[KEYS_DIR_SETTING];
        if (!string.IsNullOrWhiteSpace(setting))
        {
            return setting;
        }

        if (DatabaseProviders.UsesPostgres(configuration))
        {
            return null;
        }

        var dbPath = configuration[DataProtectionSetup.DB_PATH_SETTING] ?? DataProtectionSetup.DEFAULT_DB_PATH;
        return Path.Combine(DataProtectionSetup.KeysFolderOf(dbPath), SQLITE_SUBFOLDER);
    }

    private static InvalidOperationException NotReady()
        => new($"The voice print key store is not ready. Set {BlobStoreSetup.S3_CONNECTION_SETTING} to a bucket, or {KEYS_DIR_SETTING} to a folder, that can be written.");

    [LoggerMessage(Level = LogLevel.Warning, Message = "A stored voice print can't be read: {Reason}")]
    private partial void LogUnreadable(string reason);

    [LoggerMessage(Level = LogLevel.Error, Message = "The voice print key folder can't be used ({ErrorType})")]
    private partial void LogFolderUnusable(string errorType);

    [LoggerMessage(Level = LogLevel.Error, Message = "The voice print keys can't be kept in the S3 bucket ({ErrorType}: {Reason})")]
    private partial void LogBucketUnusable(string errorType, string reason);
}
