using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings;

// Deletes the caller's recording from the web (D23). Soft delete only: the row stays with DeletedAt set, so every query that
// leaves out deleted rows hides it and a repeat upload from the phone is still recognised.
public interface IRecordingDeletion
{
    // NotFoundException when the recording is not the caller's or is already deleted.
    Task DeleteAsync(Guid id);
}

[RegisterPerRequest(For = typeof(IRecordingDeletion))]
public class RecordingDeletion(AppDbContext db, ICurrentUser currentUser, TimeProvider clock, IRecordingEvents events) : IRecordingDeletion
{
    public async Task DeleteAsync(Guid id)
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
        var recording = await db.Recordings.SingleOrDefaultAsync(r => r.Id == id && r.UserId == userId && r.DeletedAt == null)
            ?? throw new NotFoundException("Recording not found.");
        recording.DeletedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
        await events.RaiseAsync(EventTypes.RECORDING_DELETED, recording.Id, recording.UserId, actorId: userId);
    }
}
