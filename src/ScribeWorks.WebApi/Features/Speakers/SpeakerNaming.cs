using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerNaming
{
    // A null name goes back to "Speaker N". Changes data only.
    Task RenameAsync(Guid recordingId, Guid speakerId, RenameSpeakerRequest request);
}

[RegisterPerRequest(For = typeof(ISpeakerNaming))]
public class SpeakerNaming(ISpeakerGuard guard, AppDbContext db) : ISpeakerNaming
{
    public const string INVALID_REQUEST = "invalid_request";

    public async Task RenameAsync(Guid recordingId, Guid speakerId, RenameSpeakerRequest request)
    {
        await guard.FindEditableAsync(recordingId);
        var name = Clean(request.Name);
        var speaker = await db.Speakers.SingleOrDefaultAsync(s => s.Id == speakerId && s.RecordingId == recordingId && s.MergedIntoId == null && s.RemovedAt == null)
            ?? throw new NotFoundException("Speaker not found.");
        speaker.Name = name;
        await db.SaveChangesAsync();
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
