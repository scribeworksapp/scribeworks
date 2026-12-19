using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Requests;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;
using ScribeWorks.WebApi.Features.Webhooks;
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

    Task<RecordingPageView> GetAsync(Guid id);

    Task<RecordingPageView> RenameAsync(Guid id, string title);

    Task<AudioFile> GetAudioAsync(Guid id, bool download, CancellationToken cancellationToken = default);

    // A viewer's "Remove from my list".
    Task HideAsync(Guid id);
}

[RegisterPerRequest(For = typeof(IRecordingService))]
public class RecordingService(AppDbContext db, ICurrentUser currentUser, IRecordingAccess access, IBlobStore blobs, TimeProvider clock, IRecordingEvents events, IRecordingWebhooks webhooks, ILiveEvents live, ISpeakerJobs speakerJobs, IOwnerVoiceMatching voiceMatching, IPhoneSpeakers phoneSpeakers, ISpeakersView speakersView, ILogger<RecordingService> logger, ISummaryQueue summaryQueue, ISummaryViews summaryViews, ICleanupQueue cleanupQueue, ICleanupViews cleanupViews, ITranscriptionRuns transcriptionRuns, IImproveTranscription improveTranscription, ISpeechModelChoice modelChoice, ITranscriptionStatusViews transcriptionViews, TranscriptionSignal transcriptionSignal)
    : IRecordingService
{
    private const int MaxBookmarks = 1000;

    private static readonly string[] AudioTypes = ["audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav"];

    public async Task<CreateRecordingResult> CreateAsync(CreateRecordingRequest request)
    {
        var kind = SourceKinds.Parse(request.SourceKind);
        var bookmarks = ValidBookmarks(request);
        var languages = LanguagesRules.Validate(request.Languages, request.DurationMs);
        var lineLanguages = request.Segments.Select(s => LanguagesRules.ValidLineLanguage(s.Language)).ToList();
        ServerTranscriptionRules.Validate(request);
        var existing = await db.Recordings.AsNoTracking()
            .SingleOrDefaultAsync(r => r.UserId == UserId && r.SourceKind == kind && r.ExternalId == request.ExternalId);
        if (existing != null)
        {
            return new CreateRecordingResult(new CreateRecordingResponse(existing.Id, existing.AudioBlobKey != null), false);
        }

        // A create for the server has no lines yet: the model is chosen first, so a server that can't do it answers before anything is saved.
        var serverModel = request.TranscribeOn == null ? null : await modelChoice.ChooseAsync(request.TranscribeOn.Model);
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
            SendToWebhooks = request.SendToWebhooks,
            BookmarksMs = bookmarks,
            Languages = languages,
            StartedFrom = request.StartedFrom == "lockScreen" ? RecordingStartedFrom.LockScreen : RecordingStartedFrom.App,
        };
        if (serverModel != null)
        {
            recording.TranscribeState = TranscribeState.WaitingAudio;
            recording.TranscribeModel = serverModel.Ref;
            recording.TranscribeModelNote = serverModel.Note;
            recording.TranscribeRequestedBy = UserId;
        }

        var segments = request.Segments.Select((s, index) => new RecordingSegment
        {
            RecordingId = recording.Id,
            Index = index,
            StartMs = s.StartMs,
            EndMs = s.EndMs,
            Text = s.Text,
            Language = lineLanguages[index],
        }).ToList();
        await phoneSpeakers.ApplyOnCreateAsync(request, recording, segments);
        db.Recordings.Add(recording);
        db.RecordingSegments.AddRange(segments);
        if (serverModel == null)
        {
            await transcriptionRuns.RecordAsync(recording, request.Transcription, TranscriptionRunSource.Upload);
        }

        await db.SaveChangesAsync();
        if (serverModel == null)
        {
            // The summary, clean-up and transcript.ready wait for the server's lines (D9).
            await summaryQueue.EnqueueAsync(new SummaryJob(recording.Id, SummaryJobReason.AfterUpload));
            await cleanupQueue.EnqueueAsync(new CleanupJob(recording.Id, CleanupJobReason.AfterUpload));
            await events.RaiseAsync(EventTypes.TRANSCRIPT_READY, recording.Id, recording.UserId);
        }

        await events.RaiseAsync(EventTypes.RECORDING_UPLOADED, recording.Id, recording.UserId);
        return new CreateRecordingResult(new CreateRecordingResponse(recording.Id, false), true);
    }

    private static long[] ValidBookmarks(CreateRecordingRequest request)
    {
        var marks = request.BookmarksMs ?? [];
        if (marks.Count > MaxBookmarks)
        {
            throw new BadRequestException($"BookmarksMs must have at most {MaxBookmarks} marks.", "bookmarksMs");
        }

        if (marks.Any(m => m < 0 || m > request.DurationMs))
        {
            throw new BadRequestException("Every bookmark must be between 0 and DurationMs.", "bookmarksMs");
        }

        return marks.Distinct().Order().ToArray();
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
        recording.AudioBytes = await blobs.SaveAsync(key, body, cancellationToken);
        recording.AudioBlobKey = key;
        recording.AudioContentType = mediaType;
        await db.SaveChangesAsync(cancellationToken);
        // Only now, with the audio saved, and only from waiting: an upload takes a while, and a second one that ends after the runner
        // took the job must not put it back in the queue.
        var now = clock.GetUtcNow();
        var queuedForServer = await db.Recordings
            .Where(r => r.Id == id && r.TranscribeState == TranscribeState.WaitingAudio)
            .ExecuteUpdateAsync(set => set
                .SetProperty(r => r.TranscribeState, TranscribeState.Queued)
                .SetProperty(r => r.TranscribeQueuedAt, now), cancellationToken) == 1;
        if (firstAudio)
        {
            // No bus event: recording.uploaded was raised when the recording was created. Open pages just reload.
            await SendLiveAsync(recording.UserId, new RecordingChanged(recording.Id));
        }
        if (queuedForServer)
        {
            transcriptionSignal.Wake();
        }
        else
        {
            // Does nothing while the server still has to transcribe the recording.
            await speakerJobs.EnqueueAsync(recording.Id);
        }

        await voiceMatching.AudioArrivedAsync(recording.Id);
    }

    public async Task<RecordingPageView> GetAsync(Guid id) => await PageOfAsync(await access.ForReadAsync(id));

    public async Task<RecordingPageView> RenameAsync(Guid id, string title)
    {
        var recording = await FindAsync(id);
        recording.Title = TrimmedTitle(title);
        recording.TitleChangedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
        await SendLiveAsync(recording.UserId, new RecordingChanged(recording.Id));
        return await PageOfAsync(new RecordingRead(recording, IsOwner: true));
    }

    public async Task<AudioFile> GetAudioAsync(Guid id, bool download, CancellationToken cancellationToken = default)
    {
        // Access first, so a stranger gets the same 404 whatever the flag; then a viewer may play but not download (D7).
        var read = await access.ForReadAsync(id);
        if (download && !read.IsOwner)
        {
            throw new ForbiddenException("owner_only");
        }

        var recording = read.Recording;
        if (recording.AudioBlobKey == null)
        {
            throw new NotFoundException("This recording has no audio.");
        }

        var contentType = recording.AudioContentType!;
        var downloadName = download ? RecordingLabels.DownloadName(recording.Title, contentType) : null;
        var content = await blobs.OpenReadAsync(recording.AudioBlobKey, cancellationToken);
        if (content is null)
        {
            throw new NotFoundException("This recording has no audio.");
        }

        return new AudioFile(content, contentType, downloadName);
    }

    public Task HideAsync(Guid id) => access.HideAsync(id);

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
            ?? throw new NotFoundException("not_found");
    }

    private async Task<RecordingPageView> PageOfAsync(RecordingRead read)
    {
        var r = read.Recording;
        var now = clock.GetUtcNow();
        string? sharingLabel = null;
        string? sharedLabel = null;
        if (read.IsOwner)
        {
            var people = await db.RecordingShares.AsNoTracking().CountAsync(s => s.RecordingId == r.Id && s.Via == ShareVia.Person && s.RevokedAt == null);
            sharingLabel = SharingLabels.For(r.LinkScope, people);
        }
        else
        {
            var sharedAt = await db.RecordingShares.AsNoTracking().Where(s => s.RecordingId == r.Id && s.UserId == UserId).Select(s => s.CreatedAt).SingleAsync();
            sharedLabel = SharingLabels.SharedOn(sharedAt, now);
        }

        var segments = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == r.Id).OrderBy(s => s.StartMs).ThenBy(s => s.Index).ToListAsync();
        var hasAudio = r.AudioBlobKey != null;
        var ownerName = await db.Users.AsNoTracking().Where(u => u.Id == r.UserId).Select(u => u.Name).SingleAsync();
        var speakers = await speakersView.BuildAsync(r, segments);
        var languages = RecordingLanguages.For(r, segments);
        var tagOf = RecordingLanguages.Tagger(r, segments, languages);
        var canCorrect = read.IsOwner && await improveTranscription.CanCorrectAsync(UserId, r);
        var correctionWaits = canCorrect && CorrectionWaits.IsCleaning(await db.CleanTranscripts.AsNoTracking().Where(t => t.RecordingId == r.Id).Select(t => (CleanTranscriptState?)t.State).SingleOrDefaultAsync());
        return new RecordingPageView(
            r.Id,
            r.Title,
            RecordingLabels.Kind(r.SourceKind),
            RecordingLabels.Source(r.SourceKind),
            RecordingLabels.Moment(r.RecordedAt, r.RecordedOffset),
            read.IsOwner ? RecordingLabels.Moment(r.UploadedAt, r.RecordedOffset) : null,
            RecordingLabels.Stamp(r.CopiedAt, r.RecordedOffset, r.PhoneName, "· "),
            RecordingLabels.Stamp(r.TranscribedAt, r.RecordedOffset, r.PhoneName, "· on "),
            RecordingLabels.Length(r.DurationMs),
            r.DurationMs,
            r.Words,
            read.IsOwner ? r.PhoneName : null,
            r.StartedFrom == RecordingStartedFrom.LockScreen,
            r.Engine,
            r.Language,
            languages,
            hasAudio ? $"/api/recordings/{r.Id}/audio" : null,
            hasAudio ? RecordingLabels.Audio(r.AudioContentType!, r.AudioBytes ?? 0) : null,
            segments.Select(s => new SegmentView(s.Index, (int)s.StartMs, (int)s.EndMs, RecordingLabels.Clock(s.StartMs), s.Text, speakers.SpeakerOfSegment.GetValueOrDefault(s.Index), tagOf(s))).ToList(),
            speakers.Speakers,
            read.IsOwner ? "owner" : "viewer",
            ownerName,
            sharingLabel,
            sharedLabel,
            read.IsOwner,
            read.IsOwner ? await webhooks.ViewAsync(r) : null,
            read.IsOwner ? await summaryViews.CardAsync(r.Id) : (await summaryViews.CardAsync(r.Id)) with { Details = null, CanSetUp = false, PollAfterMs = null, SuggestedTitle = null },
            await cleanupViews.ViewAsync(r.Id),
            canCorrect && !correctionWaits,
            canCorrect && correctionWaits ? CorrectionWaits.Label : null,
            await transcriptionViews.BuildAsync(r, read.IsOwner));
    }

    private static string TrimmedTitle(string title)
        => title.Trim() is { Length: > 0 } trimmed ? trimmed : throw new BadRequestException("Title cannot be blank.");
}
