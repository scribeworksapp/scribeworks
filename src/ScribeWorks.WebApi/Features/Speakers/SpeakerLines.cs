using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Features.Cleanup.Text;
using ScribeWorks.WebApi.Features.Corrections;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerLines
{
    // A null ToSpeakerId makes a new speaker. Changes data only.
    Task MoveAsync(Guid recordingId, MoveSegmentsRequest request);

    // 400 when AtChar isn't the start of a word inside the text. A null ToSpeakerId gives the second part a new speaker.
    Task SplitAsync(Guid recordingId, int index, SplitSegmentRequest request);
}

[RegisterPerRequest(For = typeof(ISpeakerLines))]
public class SpeakerLines(ISpeakerGuard guard, AppDbContext db, TimeProvider clock, CleanupWork cleanupWork, ICorrectionsOnSplit corrections) : ISpeakerLines
{
    public const string INVALID_REQUEST = "invalid_request";

    public async Task MoveAsync(Guid recordingId, MoveSegmentsRequest request)
    {
        await guard.FindEditableAsync(recordingId);
        if (request.Indexes is not { Count: > 0 } requested)
        {
            throw new BadRequestException(INVALID_REQUEST);
        }

        var indexes = requested.Distinct().ToList();
        var segments = await db.RecordingSegments.Where(s => s.RecordingId == recordingId && indexes.Contains(s.Index)).ToListAsync();
        if (segments.Count != indexes.Count)
        {
            throw new BadRequestException(INVALID_REQUEST);
        }

        var speakerId = await TargetAsync(recordingId, request.ToSpeakerId);
        foreach (var segment in segments)
        {
            segment.HandSpeakerId = speakerId;
        }

        await db.SaveChangesAsync();
    }

    public async Task SplitAsync(Guid recordingId, int index, SplitSegmentRequest request)
    {
        await guard.FindEditableAsync(recordingId);

        // The clean-up runner takes this lock before its transaction; so does the split, so the two never wait on each other in a circle.
        await cleanupWork.RowsLock.WaitAsync();
        try
        {
            // Read inside the lock: a correction saved before it is taken would otherwise be overwritten by the split.
            var segment = await db.RecordingSegments.SingleOrDefaultAsync(s => s.RecordingId == recordingId && s.Index == index)
                ?? throw new BadRequestException(INVALID_REQUEST);
            if (request.AtChar is not { } atChar || !LineSplit.IsWordStart(segment.Text, atChar))
            {
                throw new BadRequestException(INVALID_REQUEST);
            }

            var speakerId = await TargetAsync(recordingId, request.ToSpeakerId);

            // An index no line and no history row has used, so the new line does not inherit the history of a removed or replaced one.
            var highest = await db.RecordingSegments.Where(s => s.RecordingId == recordingId).MaxAsync(s => s.Index);
            var usedByHistory = await db.TranscriptCorrections.Where(c => c.RecordingId == recordingId).MaxAsync(c => (int?)c.SegmentIndex) ?? -1;
            var newIndex = Math.Max(highest, usedByHistory) + 1;
            var splitMs = LineSplit.StartOfSecondPart(segment.StartMs, segment.EndMs, atChar, segment.Text.Length);
            var rawText = segment.Text;
            db.RecordingSegments.Add(new RecordingSegment
            {
                RecordingId = recordingId,
                Index = newIndex,
                StartMs = splitMs,
                EndMs = segment.EndMs,
                Text = rawText[atChar..],
                Language = segment.Language,
                MachineSpeakerId = segment.MachineSpeakerId,
                HandSpeakerId = speakerId,
            });
            segment.EndMs = splitMs;
            segment.Text = rawText[..atChar].TrimEnd();

            var cleanShift = await SplitCleanTextAsync(recordingId, index, newIndex, rawText, atChar);
            await corrections.MoveAsync(recordingId, index, newIndex, atChar, cleanShift);
            await db.SaveChangesAsync();
        }
        finally
        {
            cleanupWork.RowsLock.Release();
        }
    }

    // The clean row of the split line becomes two rows; the result is where the second one starts in the old clean text, or null.
    // A clean-up that is running read the old lines, so it is asked to run again.
    private async Task<int?> SplitCleanTextAsync(Guid recordingId, int index, int newIndex, string rawText, int atChar)
    {
        var transcript = await db.CleanTranscripts.SingleOrDefaultAsync(t => t.RecordingId == recordingId);
        if (transcript is { State: CleanTranscriptState.Running })
        {
            transcript.RerunRequested = true;
        }

        var clean = await db.CleanSegments.SingleOrDefaultAsync(c => c.RecordingId == recordingId && c.Index == index);
        if (clean == null)
        {
            return null;
        }

        var cut = CleanCut.At(rawText, atChar, clean.Text, clean.Fixes);
        if (cut is { } halves)
        {
            var shift = clean.Text.Length - halves.Second.Text.Length;
            clean.Text = halves.First.Text;
            clean.Fixes = halves.First.Fixes;
            db.CleanSegments.Add(new CleanSegment
            {
                RecordingId = recordingId, Index = newIndex, Text = halves.Second.Text, Fixes = halves.Second.Fixes, KeptRaw = clean.KeptRaw,
            });
            return shift;
        }

        await DropFixesFromCountsAsync(recordingId, transcript, clean.Fixes);
        clean.Text = rawText[..atChar].TrimEnd();
        clean.Fixes = [];
        clean.KeptRaw = true;
        db.CleanSegments.Add(new CleanSegment { RecordingId = recordingId, Index = newIndex, Text = rawText[atChar..].TrimEnd(), KeptRaw = true });
        return null;
    }

    private async Task DropFixesFromCountsAsync(Guid recordingId, CleanTranscript? transcript, IReadOnlyList<CleanSegmentFix> dropped)
    {
        if (transcript != null)
        {
            transcript.VocabularyFixes = Math.Max(0, transcript.VocabularyFixes - dropped.Count);
        }

        foreach (var group in dropped.GroupBy(f => f.TermId))
        {
            var application = await db.VocabularyApplications.SingleOrDefaultAsync(a => a.RecordingId == recordingId && a.TermId == group.Key);
            if (application == null)
            {
                continue;
            }
            application.Count -= group.Count();
            if (application.Count <= 0)
            {
                db.VocabularyApplications.Remove(application);
            }
        }
    }

    // The speaker the lines go to: an existing one that is still in use, or a new one for null. Nothing is saved here, so a later
    // check that fails leaves no new speaker behind.
    private async Task<Guid> TargetAsync(Guid recordingId, Guid? toSpeakerId)
    {
        if (toSpeakerId is { } id)
        {
            var exists = await db.Speakers.AnyAsync(s => s.Id == id && s.RecordingId == recordingId && s.MergedIntoId == null && s.RemovedAt == null);
            return exists ? id : throw new BadRequestException(INVALID_REQUEST);
        }

        var numbers = await db.Speakers.Where(s => s.RecordingId == recordingId).ToListAsync();
        var speaker = new Speaker { Id = Guid.NewGuid(), RecordingId = recordingId, Number = SpeakerNumbers.Next(numbers), CreatedAt = clock.GetUtcNow() };
        db.Speakers.Add(speaker);
        return speaker.Id;
    }
}
