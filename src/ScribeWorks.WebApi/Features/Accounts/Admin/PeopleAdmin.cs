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
        // SQLite cannot order a DateTimeOffset, and the list is a handful of people, so it is sorted here.
        var users = await db.Users.AsNoTracking().ToListAsync();
        var rows = users
            .OrderBy(u => Rank(u.State))
            .ThenByDescending(u => u.CreatedAt)
            .Select(PersonRow.From)
            .ToList();
        return new PeopleView(rows);
    }

    private static int Rank(UserState state) => state switch
    {
        UserState.Pending => 0,
        UserState.Approved => 1,
        _ => 2,
    };

    public Task ApproveAsync(Guid id) => accounts.ApproveAsync(id);

    public Task RejectAsync(Guid id) => accounts.RejectAsync(id);
}
