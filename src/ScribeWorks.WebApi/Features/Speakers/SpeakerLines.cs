using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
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
public class SpeakerLines(ISpeakerGuard guard, AppDbContext db, TimeProvider clock) : ISpeakerLines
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
        var segment = await db.RecordingSegments.SingleOrDefaultAsync(s => s.RecordingId == recordingId && s.Index == index)
            ?? throw new BadRequestException(INVALID_REQUEST);
        if (request.AtChar is not { } atChar || !LineSplit.IsWordStart(segment.Text, atChar))
        {
            throw new BadRequestException(INVALID_REQUEST);
        }

        var speakerId = await TargetAsync(recordingId, request.ToSpeakerId);
        var highest = await db.RecordingSegments.Where(s => s.RecordingId == recordingId).MaxAsync(s => s.Index);
        var splitMs = LineSplit.StartOfSecondPart(segment.StartMs, segment.EndMs, atChar, segment.Text.Length);
        db.RecordingSegments.Add(new RecordingSegment
        {
            RecordingId = recordingId,
            Index = highest + 1,
            StartMs = splitMs,
            EndMs = segment.EndMs,
            Text = segment.Text[atChar..],
            MachineSpeakerId = segment.MachineSpeakerId,
            HandSpeakerId = speakerId,
        });
        segment.EndMs = splitMs;
        segment.Text = segment.Text[..atChar].TrimEnd();
        await db.SaveChangesAsync();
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
