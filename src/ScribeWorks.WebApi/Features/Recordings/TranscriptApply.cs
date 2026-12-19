using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings;

// Replaces the transcript of a recording the phone already uploaded (K7, D19). 404 for someone else's, deleted or unknown;
// 409 transcript_busy while speakers, clean-up or the summary of the recording is running.
public interface ITranscriptApply
{
    // Everything TranscriptReplace does once the recording is found and owned: no signed-in person is read, so a background job
    // can call it from its own scope. 404 (NotFoundException) when the recording is deleted. requestedBy is who asked for the
    // clean-up and summary that are queued again, or null.
    Task ApplyAsync(Recording recording, ReplaceTranscriptRequest request, TranscriptionRunSource source, Guid? requestedBy);
}

// One transaction replaces the lines, the languages and the speakers; the summary and clean-up are queued again after the commit.
// The transaction runs inside the clean-up rows lock, and the lock is released right after the commit: the clean-up queue takes the
// same lock and it is not re-entrant, so queueing again while holding it would hang.
// Raises the live event and no webhook event (D25): webhooks and MCP keep the payloads they have.
[RegisterPerRequest(For = typeof(ITranscriptApply))]
public class TranscriptApply(
    AppDbContext db,
    IPhoneSpeakers phoneSpeakers,
    ISpeakerResults speakerResults,
    ISummaryQueue summaryQueue,
    ICleanupQueue cleanupQueue,
    ILiveEvents live,
    CleanupWork cleanupWork,
    ITranscriptionRuns transcriptionRuns,
    ICorrectionsAroundReplace corrections) : ITranscriptApply
{
    public const string BUSY = "transcript_busy";

    public async Task ApplyAsync(Recording recording, ReplaceTranscriptRequest request, TranscriptionRunSource source, Guid? requestedBy)
    {
        var id = recording.Id;
        if (recording.DeletedAt != null)
        {
            throw new NotFoundException("not_found");
        }

        await EnsureNotBusyAsync(recording);
        var languages = LanguagesRules.Validate(request.Languages, recording.DurationMs);
        var lineLanguages = request.Segments.Select(s => LanguagesRules.ValidLineLanguage(s.Language)).ToList();
        var lineSpeakers = request.Segments.Select(s => s.Speaker).ToList();
        if (request.Speakers is null)
        {
            // A speaker on a line only makes sense with the block that says who the speakers are.
            if (lineSpeakers.Any(s => s != null))
            {
                throw new BadRequestException(PhoneSpeakersRules.INVALID_REQUEST);
            }
        }
        else
        {
            PhoneSpeakersRules.Validate(request.Speakers, lineSpeakers, request.Segments.Count);
        }

        var oldLines = await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == id).ToListAsync();
        var storedTurns = request.Speakers is null
            ? await db.RecordingSpeakerTurns.AsNoTracking().Where(t => t.RecordingId == id).OrderBy(t => t.Index).ToListAsync()
            : [];

        CleanTranscript? cleanup;
        Summary? summary;
        await cleanupWork.RowsLock.WaitAsync();
        try
        {
            // A job can have been queued or started between the first check and the lock, so the check and the states it decides on
            // are read again here, inside the lock.
            await db.Entry(recording).ReloadAsync();
            if (recording.DeletedAt != null)
            {
                throw new NotFoundException("not_found");
            }

            await EnsureNotBusyAsync(recording);
            cleanup = await db.CleanTranscripts.AsNoTracking().SingleOrDefaultAsync(t => t.RecordingId == id);
            summary = await db.Summaries.AsNoTracking().SingleOrDefaultAsync(s => s.RecordingId == id);
            await using var transaction = await db.Database.BeginTransactionAsync();

            // The corrected lines are remembered before they go (D14).
            await corrections.BeforeAsync(id);

            // The lines are made again from the phone's data. The removal is saved first: the new rows have the same keys.
            db.RecordingSegments.RemoveRange(await db.RecordingSegments.Where(s => s.RecordingId == id).ToListAsync());
            db.CleanSegments.RemoveRange(await db.CleanSegments.Where(s => s.RecordingId == id).ToListAsync());
            await db.SaveChangesAsync();

            // Clean-up lines point at raw line numbers that no longer mean the same, and saved summary parts were made from the old text.
            if (cleanup != null)
            {
                db.CleanTranscripts.Remove(await db.CleanTranscripts.SingleAsync(t => t.RecordingId == id));
            }

            if (summary != null)
            {
                db.SummaryParts.RemoveRange(await db.SummaryParts.Where(p => p.RecordingId == id).ToListAsync());
                var row = await db.Summaries.SingleAsync(s => s.RecordingId == id);
                row.PartsDone = 0;
                row.PartsTotal = 0;
            }

            if (source != TranscriptionRunSource.Server)
            {
                // The phone's lines win: a waiting, running or failed server transcription of this recording is over. A run in
                // flight finds it no longer owns the job and writes nothing.
                recording.TranscribeState = TranscribeState.None;
                recording.TranscribeProgress = 0;
                recording.TranscribeError = null;
                recording.TranscribeModelNote = null;
                recording.TranscribeClaimedBy = null;
                recording.TranscribeLeaseUntil = null;
            }

            recording.PhoneName = request.PhoneName;
            recording.Language = request.Language;
            recording.Engine = request.Engine;
            recording.TranscribedAt = request.TranscribedAt;
            recording.Languages = languages;
            recording.Words = RecordingLabels.Words(request.Segments.Select(s => s.Text));
            db.RecordingSegments.AddRange(request.Segments.Select((s, index) => NewLine(id, index, s, lineLanguages[index], oldLines)));
            var run = await transcriptionRuns.RecordAsync(recording, request.Transcription, source);
            await db.SaveChangesAsync();
            await corrections.AfterAsync(id, run.Id);

            if (request.Speakers is { } block)
            {
                await phoneSpeakers.ApplyInOpenTransactionAsync(recording, block, request.PhoneName, lineSpeakers);
            }
            else if (storedTurns.Count > 0)
            {
                var turns = storedTurns.Select(t => new SpeakerTurn((int)t.StartMs, (int)t.EndMs, t.Number)).ToList();
                await speakerResults.ApplyAsync(id, turns, keepFixes: true);
            }

            await transaction.CommitAsync();
        }
        finally
        {
            cleanupWork.RowsLock.Release();
        }

        if (request.Speakers is { } committed)
        {
            await phoneSpeakers.ApplyOwnerHintAsync(recording, committed);
        }

        await QueueAgainAsync(id, cleanup, summary, requestedBy);
        await live.ToPersonAsync(recording.UserId, new RecordingChanged(id));
    }

    private async Task EnsureNotBusyAsync(Recording recording)
    {
        var cleanup = await db.CleanTranscripts.AsNoTracking().Where(t => t.RecordingId == recording.Id).Select(t => (CleanTranscriptState?)t.State).SingleOrDefaultAsync();
        var summary = await db.Summaries.AsNoTracking().Where(s => s.RecordingId == recording.Id).Select(s => (SummaryState?)s.State).SingleOrDefaultAsync();
        if (recording.SpeakersState is SpeakersState.Queued or SpeakersState.Running
            || cleanup is CleanTranscriptState.Queued or CleanTranscriptState.Running
            || summary is SummaryState.Queued or SummaryState.Detecting or SummaryState.Summarising or SummaryState.Combining)
        {
            throw new ConflictException(BUSY);
        }
    }

    // A new line takes both speaker ids of the old line it shares the most time with, so the speaker steps find who is who and keep
    // names and hand fixes. None when they share no time.
    private static RecordingSegment NewLine(Guid recordingId, int index, SegmentInput input, string? language, IReadOnlyList<RecordingSegment> oldLines)
    {
        var best = oldLines
            .Select(o => (Line: o, Overlap: Math.Min(o.EndMs, input.EndMs) - Math.Max(o.StartMs, input.StartMs)))
            .Where(x => x.Overlap > 0)
            .OrderByDescending(x => x.Overlap).ThenBy(x => x.Line.StartMs).ThenBy(x => x.Line.Index)
            .Select(x => x.Line)
            .FirstOrDefault();
        return new RecordingSegment
        {
            RecordingId = recordingId,
            Index = index,
            StartMs = input.StartMs,
            EndMs = input.EndMs,
            Text = input.Text,
            Language = language,
            MachineSpeakerId = best?.MachineSpeakerId,
            HandSpeakerId = best?.HandSpeakerId,
        };
    }

    // Requested jobs ignore the automatic switches, as the sheet promised a new summary and clean-up; with none before, it is as after an upload.
    private async Task QueueAgainAsync(Guid id, CleanTranscript? cleanup, Summary? summary, Guid? userId)
    {
        await cleanupQueue.EnqueueAsync(cleanup is null
            ? new CleanupJob(id, CleanupJobReason.AfterUpload)
            : new CleanupJob(id, CleanupJobReason.Requested, cleanup.Mode ?? cleanup.RequestedMode, RequestedByUserId: userId));
        await summaryQueue.EnqueueAsync(summary is null
            ? new SummaryJob(id, Summaries.SummaryJobReason.AfterUpload)
            : new SummaryJob(id, Summaries.SummaryJobReason.Requested, summary.TemplateId ?? summary.RequestedTemplateId, userId));
    }
}
