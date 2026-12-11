using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerNaming
{
    // A null name goes back to "Speaker N". Changes data, then raises speakers.named.
    Task RenameAsync(Guid recordingId, Guid speakerId, RenameSpeakerRequest request);
}

[RegisterPerRequest(For = typeof(ISpeakerNaming))]
public class SpeakerNaming(ISpeakerGuard guard, AppDbContext db, IRecordingEvents events) : ISpeakerNaming
{
    public const string INVALID_REQUEST = "invalid_request";

    public async Task RenameAsync(Guid recordingId, Guid speakerId, RenameSpeakerRequest request)
    {
        var recording = await guard.FindEditableAsync(recordingId);
        var name = Clean(request.Name);
        var speaker = await db.Speakers.SingleOrDefaultAsync(s => s.Id == speakerId && s.RecordingId == recordingId && s.MergedIntoId == null && s.RemovedAt == null)
            ?? throw new NotFoundException("Speaker not found.");
        if (!string.Equals(speaker.Name?.Trim(), name, StringComparison.OrdinalIgnoreCase))
        {
            // A hand rename to another name ends the match: a Matched or Confirmed chip is never shown on someone else's name (D29).
            speaker.VoiceMatch = VoiceMatch.None;
            speaker.VoiceScore = null;
            speaker.VoiceModelSha = null;
        }

        speaker.Name = name;
        await db.SaveChangesAsync();
        await events.RaiseAsync(EventTypes.SPEAKERS_NAMED, recordingId, recording.UserId, actorId: recording.UserId, data: new Dictionary<string, string>
        {
            [SpeakersNamedBody.SPEAKER_ID] = speaker.Id.ToString(),
            [SpeakersNamedBody.NUMBER] = speaker.Number.ToString(System.Globalization.CultureInfo.InvariantCulture),
            [SpeakersNamedBody.NAME] = SpeakerLabel.Of(speaker),
        });
    }

    private static string? Clean(string? name)
    {
        if (name == null)
        {
            return null;
        }

        var trimmed = name.Trim();
        return trimmed.Length is > 0 and <= Speaker.NAME_MAX ? trimmed : throw new BadRequestException(INVALID_REQUEST);
    }
}
