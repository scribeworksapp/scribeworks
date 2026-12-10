using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Admin;

// Removes everything voice-related for one person at once.
public interface IVoiceErasure
{
    Task ForgetUserAsync(Guid userId);
}

// Hard-deletes the person's profile and pending parts with conditional deletes, so two callers at once write one event. Takes no
// IUserAccounts: UserAccounts reaches this through IVoiceProfiles, and a cycle would fail at start-up.
[RegisterPerRequest(For = typeof(IVoiceErasure))]
public sealed class VoiceErasure(AppDbContext db, VoiceAccountNotice notice, TimeProvider clock) : IVoiceErasure
{
    public async Task ForgetUserAsync(Guid userId)
    {
        bool profileWent;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            profileWent = await db.VoiceProfiles.Where(p => p.UserId == userId).ExecuteDeleteAsync() > 0;
            await db.VoiceEnrolmentChunks.Where(c => c.UserId == userId).ExecuteDeleteAsync();
            if (profileWent)
            {
                db.VoiceEvents.Add(new VoiceEvent { UserId = userId, Kind = VoiceEventKind.RemovedWithAccount, At = clock.GetUtcNow(), Client = VoiceAdmin.SERVER_CLIENT });
                await db.SaveChangesAsync();
            }

            await transaction.CommitAsync();
        }

        if (profileWent)
        {
            await notice.TellAsync([userId]);
        }
    }
}
