using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface IPhoneSpeakers
{
    // 404 for someone else's recording, 409 speakers_busy while a run is queued or running, 400 invalid_request through
    // PhoneSpeakersRules.
    Task ReplaceAsync(Guid recordingId, PhoneSpeakersRequest request);
}

[RegisterPerRequest(For = typeof(IPhoneSpeakers))]
public class PhoneSpeakers(ISpeakerGuard guard, AppDbContext db) : IPhoneSpeakers
{
    public async Task ReplaceAsync(Guid recordingId, PhoneSpeakersRequest request)
    {
        await guard.FindEditableAsync(recordingId);
        var lines = await db.RecordingSegments.CountAsync(s => s.RecordingId == recordingId);
        PhoneSpeakersRules.Validate(request.Speakers, request.Segments, lines);

#pragma warning disable S1135 // A placeholder until the phone's speakers are stored.
        // TODO: the server-accept work stores and applies the phone's speakers.
#pragma warning restore S1135
    }
}
