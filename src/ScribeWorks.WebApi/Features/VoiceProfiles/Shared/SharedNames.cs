using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

[RegisterPerRequest(For = typeof(ISharedNames))]
public sealed partial class SharedNames(AppDbContext db, ILiveEvents live, ILogger<SharedNames> logger) : ISharedNames
{
    public const int LATEST = 10;

    public async Task<SharedNamedView?> NamedAsync(Guid userId)
    {
        var named = await NamedRecordings(userId).Select(r => new { r.Id, r.UserId }).Distinct().ToListAsync();
        if (named.Count == 0)
        {
            return null;
        }

        var since = await db.VoiceEvents.AsNoTracking()
            .Where(e => e.UserId == userId && e.SharedVersion != null && (e.Kind == VoiceEventKind.Consented || e.Kind == VoiceEventKind.SharedConsented))
            .OrderByDescending(e => e.At)
            .Select(e => (DateTimeOffset?)e.At)
            .FirstOrDefaultAsync() ?? throw new InvalidOperationException("A person is named in a colleague's recording only after signing for shared matching.");
        var openable = RecordingAccess.OpenableBy(db, userId);
        var openCount = await NamedRecordings(userId).CountAsync(r => openable.Any(o => o.Id == r.Id));
        var latest = await NamedRecordings(userId).Where(r => openable.Any(o => o.Id == r.Id))
            .OrderByDescending(r => r.RecordedAt).ThenBy(r => r.Id)
            .Take(LATEST)
            .Select(r => new SharedNamedRecording(r.Id, r.Title))
            .ToListAsync();

        var people = named.Select(r => r.UserId).Distinct().Count();
        return new SharedNamedView(
            named.Count == 1 ? "Named in 1 colleague's recording" : $"Named in {named.Count} colleagues' recordings",
            DetailLabel(named.Count, people, since, openCount),
            named.Count == 1 ? "Also take my name off the recording where my voice was matched" : $"Also take my name off the {named.Count} recordings where my voice was matched",
            latest);
    }

    public async Task RemoveAsync(Guid userId)
    {
        var speakers = await db.Speakers
            .Where(s => s.VoiceUserId == userId && s.VoiceMatch == VoiceMatch.Matched && s.MergedIntoId == null && s.RemovedAt == null)
            .Join(db.Recordings.Where(r => r.UserId != userId), s => s.RecordingId, r => r.Id, (s, _) => s)
            .ToListAsync();
        if (speakers.Count == 0)
        {
            return;
        }

        foreach (var speaker in speakers)
        {
            speaker.ClearVoice();
            speaker.Name = null;
        }

        await db.SaveChangesAsync();

        var changed = speakers.Select(s => s.RecordingId).Distinct().ToList();
        var recordings = await db.Recordings.AsNoTracking().Where(r => changed.Contains(r.Id) && r.DeletedAt == null).Select(r => new { r.Id, r.UserId }).ToListAsync();
        foreach (var recording in recordings)
        {
            try
            {
                await live.ToPersonAsync(recording.UserId, new RecordingChanged(recording.Id));
            }
            catch (Exception exception)
            {
                LogSendFailed(exception);
            }
        }
    }

    // A match counts when the speaker is live and Matched to the person, in a recording that isn't deleted and someone else owns.
    private IQueryable<Recording> NamedRecordings(Guid userId)
        => db.Recordings.AsNoTracking().Where(r => r.DeletedAt == null && r.UserId != userId
            && db.Speakers.Any(s => s.RecordingId == r.Id && s.VoiceUserId == userId && s.VoiceMatch == VoiceMatch.Matched && s.MergedIntoId == null && s.RemovedAt == null));

    private static string DetailLabel(int recordings, int people, DateTimeOffset since, int open)
    {
        var madeBy = $"Made by {people} {(people == 1 ? "person" : "people")} since {since.UtcDateTime.ToString("d MMM yyyy", CultureInfo.InvariantCulture)}.";
        if (recordings == 1)
        {
            return open == 0 ? $"{madeBy} You can't open it." : $"{madeBy} You can open it:";
        }

        return open switch
        {
            0 => $"{madeBy} You can't open any of them.",
            > LATEST => $"{madeBy} You can open {open} of them. The latest {LATEST}:",
            _ => $"{madeBy} You can open {open} of them:",
        };
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not tell a recording's owner that a name was taken off")]
    private partial void LogSendFailed(Exception exception);
}
