using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;

namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// What an admin does with the list of people (C5): see everyone, approve or reject. The state changes themselves belong to IUserAccounts.
public interface IPeopleAdmin
{
    // Pending first, then approved, then rejected; newest first within each.
    Task<PeopleView> ListAsync();

    Task ApproveAsync(Guid id);

    Task RejectAsync(Guid id);
}

[RegisterPerRequest(For = typeof(IPeopleAdmin))]
public class PeopleAdmin(AppDbContext db, IUserAccounts accounts) : IPeopleAdmin
{
    public async Task<PeopleView> ListAsync()
    {
        var users = await db.Users.AsNoTracking()
            .OrderBy(u => u.State == UserState.Pending ? 0 : u.State == UserState.Approved ? 1 : 2)
            .ThenByDescending(u => u.CreatedAt)
            .ToListAsync();
        return new PeopleView([.. users.Select(PersonRow.From)]);
    }

    public Task ApproveAsync(Guid id) => accounts.ApproveAsync(id);

    public Task RejectAsync(Guid id) => accounts.RejectAsync(id);
}
