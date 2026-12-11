using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Accounts;

// Marks a person as seen (D31, D35), which keeps their voice profile from expiring. Call it only after a successful use by an
// Approved person: a sign-in by any approved route, a phone's session, an agent's token, or a page's cookie session. Never from
// UserAccounts.SignInAsync (the test scheme runs it on every request, and it runs for Pending and Rejected people too) and never
// from EnsureApprovedAsync.
public interface ILastSeen
{
    // Writes User.LastSeenAt at most once a day. A person who doesn't exist is ignored.
    Task TouchAsync(Guid userId);
}

[RegisterPerRequest(For = typeof(ILastSeen))]
public sealed class LastSeen(AppDbContext db, TimeProvider clock) : ILastSeen
{
    private static readonly TimeSpan _interval = TimeSpan.FromDays(1);

    // One conditional update, so instances sharing one Postgres can't both write inside the same day.
    public async Task TouchAsync(Guid userId)
    {
        var now = clock.GetUtcNow();
        var staleBefore = now - _interval;
        await db.Users
            .Where(u => u.Id == userId && (u.LastSeenAt == null || u.LastSeenAt <= staleBefore))
            .ExecuteUpdateAsync(set => set.SetProperty(u => u.LastSeenAt, now));
    }
}
