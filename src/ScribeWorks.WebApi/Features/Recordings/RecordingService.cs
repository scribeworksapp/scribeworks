using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings;

// The caller's recordings: upload, list, read, rename and audio. Every query is scoped to the caller and leaves out deleted
// rows, so someone else's recording or a deleted one is a 404.
public interface IRecordingService
{
    // Idempotent on the caller + source kind + external id, deleted rows included: a repeat returns the existing id and ignores the body.
    Task<CreateRecordingResult> CreateAsync(CreateRecordingRequest request);

    Task PutAudioAsync(Guid id, string? contentType, Stream body, CancellationToken cancellationToken);

    // summary is any (or empty), has, none or failed: has is a current summary text with no failure, failed is a failed job,
    // none is everything else (no row, or a first job still waiting). q also matches the current summary text.
    Task<RecordingsPageView> ListAsync(string? query, string? source, string? summary);

    Task<RecordingPageView> GetAsync(Guid id);

    Task<RecordingPageView> RenameAsync(Guid id, string title);

    Task<AudioFile> GetAudioAsync(Guid id, bool download);
}

[RegisterPerRequest(For = typeof(IRecordingService))]
public class RecordingService(AppDbContext db, ICurrentUser currentUser, IBlobStore blobs, TimeProvider clock, IRecordingEvents events, ILiveEvents live, ILogger<RecordingService> logger, ISummaryQueue summaryQueue, ISummaryViews summaryViews)
    : IRecordingService
{
    private static readonly string[] AudioTypes = ["audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav"];

    public async Task<CreateRecordingResult> CreateAsync(CreateRecordingRequest request)
    {
        var kind = ParseKind(request.SourceKind);
        var existing = await db.Recordings.AsNoTracking()
            .SingleOrDefaultAsync(r => r.UserId == UserId && r.SourceKind == kind && r.ExternalId == request.ExternalId);
        if (existing != null)
        {
            return new CreateRecordingResult(new CreateRecordingResponse(existing.Id, existing.AudioBlobKey != null), false);
        }

        var recording = new Recording
        {
            Id = Guid.NewGuid(),
            UserId = UserId,
            SourceKind = kind,
            SourceName = request.SourceName,
            ExternalId = request.ExternalId,
            Title = TrimmedTitle(request.Title),
            RecordedAt = request.RecordedAt,
            RecordedOffsetMinutes = (int)request.RecordedAt.Offset.TotalMinutes,
            DurationMs = request.DurationMs,
            PhoneName = request.PhoneName,
            Language = request.Language,
            Engine = request.Engine,
            Words = RecordingLabels.Words(request.Segments.Select(s => s.Text)),
            UploadedAt = clock.GetUtcNow(),
            CopiedAt = request.CopiedAt,
            TranscribedAt = request.TranscribedAt,
        };
        db.Recordings.Add(recording);
        db.RecordingSegments.AddRange(request.Segments.Select((s, index) => new RecordingSegment
        {
            RecordingId = recording.Id,
            Index = index,
            StartMs = s.StartMs,
            EndMs = s.EndMs,
            Text = s.Text,
        }));
        await db.SaveChangesAsync();
        await summaryQueue.EnqueueAsync(new SummaryJob(recording.Id, SummaryJobReason.AfterUpload));
        await events.RaiseAsync(EventTypes.TRANSCRIPT_READY, recording.Id, recording.UserId);
        if (!request.AudioFollows)
        {
            await events.RaiseAsync(EventTypes.RECORDING_UPLOADED, recording.Id, recording.UserId);
        }
        return new CreateRecordingResult(new CreateRecordingResponse(recording.Id, false), true);
    }

    public async Task PutAudioAsync(Guid id, string? contentType, Stream body, CancellationToken cancellationToken)
    {
        var recording = await FindAsync(id);
        var mediaType = MediaTypeHeaderValue.TryParse(contentType, out var parsed) ? parsed.MediaType.Value?.ToLowerInvariant() : null;
        if (mediaType == null || !AudioTypes.Contains(mediaType))
        {
            throw new UnsupportedMediaTypeException($"Audio must be one of {string.Join(", ", AudioTypes)}.");
        }

        var firstAudio = recording.AudioBlobKey == null;
        var key = recording.Id.ToString("N");
        await blobs.SaveAsync(key, body, cancellationToken);
        recording.AudioBlobKey = key;
        recording.AudioContentType = mediaType;
        recording.AudioBytes = new FileInfo(blobs.PathOf(key)).Length;
        await db.SaveChangesAsync(cancellationToken);
        if (firstAudio)
        {
            await events.RaiseAsync(EventTypes.RECORDING_UPLOADED, recording.Id, recording.UserId);
        }
    }

    public async Task<RecordingsPageView> ListAsync(string? query, string? source, string? summary)
    {
        var mine = db.Recordings.AsNoTracking().Where(r => r.UserId == UserId && r.DeletedAt == null);
        var filtered = mine;
        if (!string.IsNullOrWhiteSpace(source))
        {
            var kind = ParseKind(source);
            filtered = filtered.Where(r => r.SourceKind == kind);
        }
        if (!string.IsNullOrWhiteSpace(query))
        {
            var needle = query.Trim();
            var pattern = $"%{EscapeLike(needle)}%";
            filtered = filtered.Where(r => EF.Functions.Like(r.Title, pattern, "\\")
                || db.Summaries.Any(s => s.RecordingId == r.Id
                    && db.SummaryVersions.Any(v => v.RecordingId == r.Id && v.Number == s.CurrentVersionNumber && EF.Functions.Like(v.Markdown, pattern, "\\"))));
        }
        filtered = FilteredBySummary(filtered, summary);

        var recordings = await filtered.OrderByDescending(r => r.RecordedAt).ToListAsync();
        var summaries = await summaryViews.RowSummariesAsync(recordings.Select(r => r.Id).ToList());
        var rows = recordings.Select(r => RowOf(r, summaries[r.Id])).ToList();
        var totalDurationMs = recordings.Sum(r => r.DurationMs);
        var counts = await mine.GroupBy(r => r.SourceKind).Select(g => new { Kind = g.Key, Count = g.Count() }).ToListAsync();
        var sources = counts
            .OrderByDescending(g => g.Count).ThenBy(g => g.Kind)
            .Select(g => new SourceCount(RecordingLabels.Kind(g.Kind), RecordingLabels.Source(g.Kind), g.Count))
            .ToList();
        return new RecordingsPageView(rows, sources, rows.Count, totalDurationMs, counts.Count == 0);
    }

    public async Task<RecordingPageView> GetAsync(Guid id) => await PageOfAsync(await FindAsync(id, track: false));

    public async Task<RecordingPageView> RenameAsync(Guid id, string title)
    {
        var recording = await FindAsync(id);
        recording.Title = TrimmedTitle(title);
        await db.SaveChangesAsync();
        await SendLiveAsync(recording.UserId, new RecordingChanged(recording.Id));
        return await PageOfAsync(recording);
    }

    public async Task<AudioFile> GetAudioAsync(Guid id, bool download)
    {
        var recording = await FindAsync(id, track: false);
        if (recording.AudioBlobKey == null)
        {
            throw new NotFoundException("This recording has no audio.");
        }

        var contentType = recording.AudioContentType!;
        var downloadName = download ? $"{recording.Title}.{RecordingLabels.Extension(contentType)}" : null;
        return new AudioFile(blobs.PathOf(recording.AudioBlobKey), contentType, downloadName);
    }

    // Open screens re-read on a live event; one that misses it reads fresh on its next load, so a send that fails is logged
    // and the change still succeeds.
    private async Task SendLiveAsync(Guid ownerId, LiveEvent e)
    {
        try
        {
            await live.ToPersonAsync(ownerId, e);
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not send live event {LiveEvent} for recording owner {UserId}", e.GetType().Name, ownerId);
        }
    }

    private Guid UserId => currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");

    private async Task<Recording> FindAsync(Guid id, bool track = true)
    {
        var recordings = track ? db.Recordings : db.Recordings.AsNoTracking();
        return await recordings.SingleOrDefaultAsync(r => r.Id == id && r.UserId == UserId && r.DeletedAt == null)
            ?? throw new NotFoundException("Recording not found.");
    }

    private async Task<RecordingPageView> PageOfAsync(Recording r)
    {
        var segments = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == r.Id).OrderBy(s => s.Index).ToListAsync();
        var hasAudio = r.AudioBlobKey != null;
        return new RecordingPageView(
            r.Id,
            r.Title,
            RecordingLabels.Kind(r.SourceKind),
            RecordingLabels.Source(r.SourceKind),
            RecordingLabels.Moment(r.RecordedAt, r.RecordedOffset),
            RecordingLabels.Moment(r.UploadedAt, r.RecordedOffset),
            RecordingLabels.Stamp(r.CopiedAt, r.RecordedOffset, r.PhoneName, "· "),
            RecordingLabels.Stamp(r.TranscribedAt, r.RecordedOffset, r.PhoneName, "· on "),
            RecordingLabels.Length(r.DurationMs),
            r.Words,
            r.PhoneName,
            r.Engine,
            r.Language,
            hasAudio ? $"/api/recordings/{r.Id}/audio" : null,
            hasAudio ? RecordingLabels.Audio(r.AudioContentType!, r.AudioBytes ?? 0) : null,
            segments.Select(s => new SegmentView((int)s.StartMs, RecordingLabels.Clock(s.StartMs), s.Text)).ToList(),
            await summaryViews.CardAsync(r.Id));
    }

    private static RecordingRow RowOf(Recording r, SummaryRowView summary) => new(
        r.Id,
        r.Title,
        RecordingLabels.Kind(r.SourceKind),
        RecordingLabels.Source(r.SourceKind),
        RecordingLabels.Moment(r.RecordedAt, r.RecordedOffset),
        RecordingLabels.Length(r.DurationMs),
        r.Words,
        r.PhoneName,
        r.AudioBlobKey != null,
        summary);

    private IQueryable<Recording> FilteredBySummary(IQueryable<Recording> recordings, string? filter)
    {
        var failed = db.Summaries.Where(s => s.State == Features.Summaries.Data.SummaryState.Failed).Select(s => s.RecordingId);
        var has = db.Summaries.Where(s => s.State != Features.Summaries.Data.SummaryState.Failed && s.CurrentVersionNumber != null).Select(s => s.RecordingId);
        return filter?.Trim().ToLowerInvariant() switch
        {
            null or "" or "any" => recordings,
            "has" => recordings.Where(r => has.Contains(r.Id)),
            "failed" => recordings.Where(r => failed.Contains(r.Id)),
            "none" => recordings.Where(r => !has.Contains(r.Id) && !failed.Contains(r.Id)),
            _ => throw new BadRequestException($"Unknown summary filter '{filter}'."),
        };
    }

    private static string EscapeLike(string text) => text.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    private static SourceKind ParseKind(string value)
        => Enum.TryParse<SourceKind>(value, ignoreCase: true, out var kind) && Enum.IsDefined(kind)
            ? kind
            : throw new BadRequestException($"Unknown source kind '{value}'.");

    private static string TrimmedTitle(string title)
        => title.Trim() is { Length: > 0 } trimmed ? trimmed : throw new BadRequestException("Title cannot be blank.");
}
