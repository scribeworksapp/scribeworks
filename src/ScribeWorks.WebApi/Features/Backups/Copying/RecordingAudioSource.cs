using System.Globalization;
using System.Linq.Expressions;
using System.Runtime.CompilerServices;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Features.Backups.Copying;

// The audio a run copies, when it is kept in a folder. Audio in S3 is never copied. Every read of the database takes a
// connection of its own and gives it back before the keys are handed out, so none is held while a file uploads.
public sealed class RecordingAudioSource(IServiceScopeFactory scopes, IBlobStore blobs, IConfiguration configuration) : IBackupFileSource
{
    // The version of a file that is gone or can't be read. No copy has it, so the run tries to open the file and leaves
    // the older copy where it is: a gone file is counted as missing, and an unreadable one fails the run.
    private const string NO_COPY_VERSION = "0";

    private const string VERSION_FORMAT = "yyyyMMddHHmmssfffffff";

    private const int PAGE_SIZE = 200;

    public BackupFileRules Rules { get; } = new(
        FileCopyMode.OneObjectPerFile,
        versioned: true,
        NewPassphraseRule.KeepOldCopies,
        unreadable: UnreadableFileRule.CountAndContinue);

    public async IAsyncEnumerable<BackupFile> ListAsync([EnumeratorCancellation] CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(configuration[BlobStoreSetup.S3_CONNECTION_SETTING]) || !await IncludesAudioAsync(cancellationToken))
        {
            yield break;
        }

        // The run removes deleted copies only once it has the whole list, so an unreadable file must not throw here.
        // Those come last, so that every other file is copied before one of them fails the run.
        var unreadable = new List<string>();
        await foreach (var key in KeysAsync(r => r.DeletedAt == null, cancellationToken))
        {
            var version = await ListedVersionAsync(key, cancellationToken);
            if (version == null)
            {
                unreadable.Add(key);
                continue;
            }

            yield return new BackupFile(key, version);
        }

        foreach (var key in unreadable)
        {
            yield return new BackupFile(key, NO_COPY_VERSION);
        }
    }

    // Whatever the switch and the store say: a deleted recording's copies have to go.
    public IAsyncEnumerable<string> ListDeletedAsync(CancellationToken cancellationToken) =>
        KeysAsync(r => r.DeletedAt != null, cancellationToken);

    public async Task<BackupFileContent?> OpenAsync(string key, CancellationToken cancellationToken)
    {
        var contentType = await ContentTypeAsync(key, cancellationToken);
        if (contentType == null)
        {
            return null;
        }

        // The stream is the caller's to dispose, and the version is read from the same open file as the bytes.
        var content = await ReadBlobAsync(key, cancellationToken);
        return content == null ? null : new BackupFileContent(content.Content, contentType, VersionOf(content));
    }

    private static string VersionOf(BlobContent content) =>
        content.LastModified.UtcDateTime.ToString(VERSION_FORMAT, CultureInfo.InvariantCulture);

    // Null when the file can't be read.
    private async Task<string?> ListedVersionAsync(string key, CancellationToken cancellationToken)
    {
        try
        {
            await using var content = await ReadBlobAsync(key, cancellationToken);
            return content == null ? NO_COPY_VERSION : VersionOf(content);
        }
        catch (BackupFileUnreadableException)
        {
            return null;
        }
    }

    // Null when the file is gone.
    private async Task<BlobContent?> ReadBlobAsync(string key, CancellationToken cancellationToken)
    {
        try
        {
            return await blobs.OpenReadAsync(key, cancellationToken);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new BackupFileUnreadableException(key);
        }
    }

    private async Task<bool> IncludesAudioAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.BackupSettings.AnyAsync(s => s.IncludeAudio, cancellationToken);
    }

    private async Task<string?> ContentTypeAsync(string key, CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Recordings.Where(r => r.AudioBlobKey == key).Select(r => r.AudioContentType).FirstOrDefaultAsync(cancellationToken);
    }

    private async IAsyncEnumerable<string> KeysAsync(
        Expression<Func<Recording, bool>> which, [EnumeratorCancellation] CancellationToken cancellationToken)
    {
        var after = string.Empty;
        List<string> page;
        do
        {
            page = await PageAsync(which, after, cancellationToken);
            foreach (var key in page)
            {
                yield return key;
                after = key;
            }
        }
        while (page.Count == PAGE_SIZE);
    }

    private async Task<List<string>> PageAsync(Expression<Func<Recording, bool>> which, string after, CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Recordings
            .Where(which)
            .Where(r => r.AudioBlobKey != null && string.Compare(r.AudioBlobKey, after) > 0)
            .OrderBy(r => r.AudioBlobKey)
            .Select(r => r.AudioBlobKey!)
            .Take(PAGE_SIZE)
            .ToListAsync(cancellationToken);
    }
}
