using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Contracts;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// What is and isn't in a backup, and the note beside the audio switch.
[RegisterPerRequest]
public sealed class BackupCoverage(AppDbContext db, IConfiguration configuration, BackupAudioLocation audio)
{
    public async Task<(IReadOnlyList<BackupCoverageView> Coverage, BackupAudioView Audio)> OfAsync(
        bool includeAudio, CancellationToken cancellationToken)
    {
        var inFolder = audio.S3 == null;
        var (recordings, bytes) = inFolder ? await AudioAsync(cancellationToken) : (0, 0L);
        var size = RecordingLabels.Size(bytes);
        var audioText = (inFolder, includeAudio) switch
        {
            (false, _) => "Audio in your S3 bucket is not included. Protect the bucket itself, for example with versioning.",
            (true, false) => "Left out by the switch below.",
            _ => $"{BackupLabels.Count(recordings, "recording")}, {size} on this server. "
                + "When someone deletes a recording, its copy goes at the next backup.",
        };
        IReadOnlyList<BackupCoverageView> coverage =
        [
            new("Database", true,
                "Accounts, transcripts, summaries and settings. Transcripts of deleted recordings are still in the database, so they are in here too."),
            new("Sign-in keys", true,
                DatabaseProviders.UsesPostgres(configuration)
                    ? "Stored in the database."
                    : "Kept beside the database file. They also open saved AI keys and webhook secrets."),
            new("Audio", inFolder && includeAudio, audioText),
            new("Voice prints", false, "Left out, with their keys. After a restore, people read the three short passages again."),
        ];
        return (coverage, new BackupAudioView(inFolder, inFolder ? Note(bytes) : null));
    }

    private static string Note(long bytes) => bytes == 0
        ? "There is no audio to copy yet."
        : $"The first backup copies all {RecordingLabels.Size(bytes)} and can take hours. Later ones copy only what is new.";

    // Recordings that aren't deleted and have audio.
    private async Task<(int Recordings, long Bytes)> AudioAsync(CancellationToken cancellationToken)
    {
        var kept = db.Recordings.AsNoTracking().Where(r => r.DeletedAt == null && r.AudioBlobKey != null);
        return (await kept.CountAsync(cancellationToken), await kept.SumAsync(r => r.AudioBytes ?? 0, cancellationToken));
    }
}
