using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings;

// The one rule for who may read a recording (C4). RecordingService (read, audio, transcript, hide) and nothing else calls it.
public interface IRecordingAccess
{
    // The recording for its owner or a viewer (recording the visit); 404 for anyone else and for a deleted recording.
    Task<RecordingRead> ForReadAsync(Guid id);

    // A viewer's "Remove from my list"; 404 for the owner and for a stranger.
    Task HideAsync(Guid id);
}

#pragma warning disable S1135
// TODO: replace the placeholder: admit viewers (a person share, or a server-wide link), record their visits, and hide.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IRecordingAccess))]
public class RecordingAccess(AppDbContext db, ICurrentUser currentUser) : IRecordingAccess
{
    public async Task<RecordingRead> ForReadAsync(Guid id)
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
        var recording = await db.Recordings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == id && r.UserId == userId && r.DeletedAt == null)
            ?? throw new NotFoundException("not_found");
        return new RecordingRead(recording, IsOwner: true);
    }

    public Task HideAsync(Guid id) => throw new NotFoundException("not_found");
}
