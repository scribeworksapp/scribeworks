using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// S1135 flags each placeholder marker below as an error; they stay until the real people rules replace the placeholders.
#pragma warning disable S1135

// What an admin does with the list of people (C3): see everyone, approve, reject, change a role. The state changes themselves
// belong to IUserAccounts.
public interface IPeopleAdmin
{
    // Waiting first, then active, then disabled; newest first within each.
    Task<PeopleView> ListAsync();

    Task ApproveAsync(Guid id);

    Task RejectAsync(Guid id);

    // "admin" or "member"; anything else is a BadRequestException (bad_role).
    Task SetRoleAsync(Guid id, string? role);
}

[RegisterPerRequest(For = typeof(IPeopleAdmin))]
public class PeopleAdmin(AppDbContext db, IUserAccounts accounts, SignUpSettings signUp, ICurrentUser currentUser) : IPeopleAdmin
{
    public async Task<PeopleView> ListAsync()
    {
        var users = await db.Users.AsNoTracking()
            .OrderBy(u => u.State == UserState.Pending ? 0 : u.State == UserState.Approved ? 1 : 2)
            .ThenByDescending(u => u.CreatedAt)
            .ToListAsync();
        // TODO: replace the placeholder: recordings is each person's own non-deleted recordings, invites are the open invites.
        var people = users.Select(u => PersonRow.From(u, 0, currentUser.Id)).ToList();
        IReadOnlyList<InviteRow> invites = [];
        var counts = new PeopleCounts(
            people.Count,
            users.Count(u => u.State == UserState.Pending),
            0,
            users.Count(u => u.State == UserState.Approved && u.IsAdmin));
        return new PeopleView(new SignUpView(signUp.Mode, signUp.AllowedDomains), counts, people, invites);
    }

    public Task ApproveAsync(Guid id) => accounts.ApproveAsync(id);

    public Task RejectAsync(Guid id) => accounts.RejectAsync(id);

    // TODO: replace the placeholder: demoting the last approved admin is a 409 last_admin; today the role passes straight through.
    public Task SetRoleAsync(Guid id, string? role) => role switch
    {
        "admin" => accounts.SetRoleAsync(id, true),
        "member" => accounts.SetRoleAsync(id, false),
        _ => throw new BadRequestException("bad_role"),
    };
}
