using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerMerging
{
    // 400 invalid_request when it is the speaker itself or not in this recording. Changes data only.
    Task MergeAsync(Guid recordingId, Guid speakerId, MergeSpeakerRequest request);

    // Undoes a merge. No time limit here.
    Task UnmergeAsync(Guid recordingId, Guid speakerId);
}

[RegisterPerRequest(For = typeof(ISpeakerMerging))]
public class SpeakerMerging(ISpeakerGuard guard, AppDbContext db) : ISpeakerMerging
{
    public const string INVALID_REQUEST = "invalid_request";

    public async Task MergeAsync(Guid recordingId, Guid speakerId, MergeSpeakerRequest request)
    {
        await guard.FindEditableAsync(recordingId);
        var from = await InRecordingAsync(recordingId, speakerId);
        var into = await InRecordingAsync(recordingId, request.IntoSpeakerId ?? throw new BadRequestException(INVALID_REQUEST));

        // The target must be a live speaker of its own: a merged or removed one would send the lines to a speaker that is
        // gone, and merging into a merged speaker is how a loop starts.
        if (from.Id == into.Id || IsGone(from) || IsGone(into))
        {
            throw new BadRequestException(INVALID_REQUEST);
        }

        from.MergedIntoId = into.Id;
        await db.SaveChangesAsync();
    }

    public async Task UnmergeAsync(Guid recordingId, Guid speakerId)
    {
        await guard.FindEditableAsync(recordingId);
        var speaker = await InRecordingAsync(recordingId, speakerId);
        if (speaker.MergedIntoId == null)
        {
            throw new BadRequestException(INVALID_REQUEST);
        }

        speaker.MergedIntoId = null;
        await db.SaveChangesAsync();
    }

    private static bool IsGone(Speaker speaker) => speaker.MergedIntoId != null || speaker.RemovedAt != null;

    private async Task<Speaker> InRecordingAsync(Guid recordingId, Guid speakerId)
        => await db.Speakers.SingleOrDefaultAsync(s => s.Id == speakerId && s.RecordingId == recordingId)
            ?? throw new BadRequestException(INVALID_REQUEST);
}
