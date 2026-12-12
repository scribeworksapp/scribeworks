using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts.Invites;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// What an admin does with the list of people (C3): see everyone, approve, reject, change a role. The state changes themselves
// belong to IUserAccounts.
public interface IPeopleAdmin
{
    // Waiting first, then active, then disabled; newest first within each. Invites: open ones only, newest first.
    Task<PeopleView> ListAsync();

    Task ApproveAsync(Guid id);

    // Disable, on any state. 409 cannot_reject_yourself, then 409 last_admin for the only approved admin.
    Task RejectAsync(Guid id);

    // "admin" or "member"; anything else is a BadRequestException (bad_role). Demoting the only approved admin is 409 last_admin.
    Task SetRoleAsync(Guid id, string? role);
}

[RegisterPerRequest(For = typeof(IPeopleAdmin))]
public class PeopleAdmin(AppDbContext db, IUserAccounts accounts, SignUpSettings signUp, ICurrentUser currentUser, IAgentConnections agentConnections, TimeProvider clock) : IPeopleAdmin
{
    public async Task<PeopleView> ListAsync()
    {
        var users = await db.Users.AsNoTracking()
            .OrderBy(u => u.State == UserState.Pending ? 0 : u.State == UserState.Approved ? 1 : 2)
            .ThenByDescending(u => u.CreatedAt)
            .ToListAsync();
        var recordings = await db.Recordings.AsNoTracking()
            .Where(r => r.DeletedAt == null)
            .GroupBy(r => r.UserId)
            .Select(g => new { UserId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.UserId, g => g.Count);
        var people = users.Select(u => PersonRow.From(u, recordings.GetValueOrDefault(u.Id), currentUser.Id)).ToList();
        var now = clock.GetUtcNow();
        var invites = (await db.Invites.AsNoTracking()
                .Where(i => i.UsedAt == null && i.CancelledAt == null && i.ExpiresAt > now)
                .OrderByDescending(i => i.CreatedAt)
                .ToListAsync())
            .Select(i => new InviteRow(i.Id, i.Email, i.IsAdmin ? "admin" : "member", i.ExpiresAt.UtcDateTime.ToString(InviteService.EXPIRES_FORMAT, CultureInfo.InvariantCulture)))
            .ToList();
        var counts = new PeopleCounts(
            people.Count,
            users.Count(u => u.State == UserState.Pending),
            invites.Count,
            users.Count(u => u.State == UserState.Approved && u.IsAdmin));
        var state = await signUp.GetAsync();
        return new PeopleView(new SignUpView(state.Mode, state.AllowedDomains), counts, people, invites);
    }

    public Task ApproveAsync(Guid id) => accounts.ApproveAsync(id);

    // Yourself first (cannot_reject_yourself, in IUserAccounts), then the last approved admin. A rejected person's agents are
    // revoked too (S14).
    public async Task RejectAsync(Guid id)
    {
        if (id != currentUser.Id)
        {
            await GuardLastAdminAsync(id);
        }
        await accounts.RejectAsync(id);
        await agentConnections.RevokeAllForUserAsync(id);
    }

    public async Task SetRoleAsync(Guid id, string? role)
    {
        var isAdmin = role switch
        {
            "admin" => true,
            "member" => false,
            _ => throw new BadRequestException("bad_role"),
        };
        if (!isAdmin)
        {
            await GuardLastAdminAsync(id);
        }
        await accounts.SetRoleAsync(id, isAdmin);
    }

    // Turning off or demoting the only approved admin would leave nobody to run the server. An unknown id passes through to
    // IUserAccounts, which answers 404.
    private async Task GuardLastAdminAsync(Guid id)
    {
        var admins = await db.Users.AsNoTracking().Where(u => u.IsAdmin && u.State == UserState.Approved).Select(u => u.Id).ToListAsync();
        if (admins.Count == 1 && admins[0] == id)
        {
            throw new ConflictException("last_admin");
        }
    }
}
