using System.Collections.Concurrent;
using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// Protects voice prints at rest, in a key ring of its own (D12). Never the app's default Data Protection provider: on Postgres
// that one keeps its keys in the database, beside the data it would protect. This ring is a folder: SCRIBEWORKS_VOICE_KEYS_DIR
// when it is set (a mounted volume), otherwise on SQLite the "voice-prints" sub-folder of the cookie keys folder. On Postgres
// without the setting there is no key ring, so IsKeyStoreReady is false and Protect refuses. Nothing falls back.
//
// Every instance of one server must read the same SCRIBEWORKS_VOICE_KEYS_DIR (D36), or a print one instance made is unreadable
// to another. TryUnprotect then answers null rather than throwing. Nothing here ever logs a print or its bytes.
// AG0018 and AG0020 want collections instead of arrays and never null, but a print is a float[] and a stored print a byte[] by
// contract, and "unreadable" is a null print.
#pragma warning disable AG0018, AG0020
[RegisterSingleton]
public sealed partial class VoicePrints(IConfiguration configuration, ILogger<VoicePrints> logger)
{
    public const string KEYS_DIR_SETTING = "SCRIBEWORKS_VOICE_KEYS_DIR";

    public const string APPLICATION_NAME = "scribe-works-voice-prints";

    public const string PURPOSE = "ScribeWorks.VoicePrints.v1";

    private const string SQLITE_SUBFOLDER = "voice-prints";

    // One protector per folder; the folder itself is read from the configuration every time.
    private readonly ConcurrentDictionary<string, IDataProtector> _protectors = new(StringComparer.Ordinal);

    public bool IsKeyStoreReady => TryGetProtector() is not null;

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

    private IDataProtector? TryGetProtector()
    {
        var folder = ChooseFolder();
        if (folder is null)
        {
            return null;
        }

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
        => new($"The voice print key store is not ready. Set {KEYS_DIR_SETTING} to a folder that can be written.");

    [LoggerMessage(Level = LogLevel.Warning, Message = "A stored voice print can't be read: {Reason}")]
    private partial void LogUnreadable(string reason);

    [LoggerMessage(Level = LogLevel.Error, Message = "The voice print key folder can't be used ({ErrorType})")]
    private partial void LogFolderUnusable(string errorType);
}
