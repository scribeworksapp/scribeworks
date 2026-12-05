using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Accounts;

// Who may use ScribeWorks: signing in, and the changes an admin makes to a person's state.
public interface IUserAccounts
{
    // Creates or updates the person. The email equal to SCRIBEWORKS_ADMIN_EMAIL becomes an approved admin only while no
    // admin exists; anyone else starts Pending.
    Task<User> SignInAsync(string email, string name, string? photoUrl);

    Task<User?> FindAsync(Guid id);

    // The person making this request, or null when signed out.
    Task<User?> FindCurrentAsync();

    // Pending or Rejected → Approved. NotFoundException for an unknown id.
    Task ApproveAsync(Guid id);

    // → Rejected, and no longer admin. NotFoundException for an unknown id, ConflictException for yourself.
    Task RejectAsync(Guid id);

    // Makes the person an admin or a member. No guard (the last-admin rule lives in PeopleAdmin). NotFoundException for an
    // unknown id.
    Task SetRoleAsync(Guid id, bool isAdmin);
}

[RegisterPerRequest(For = typeof(IUserAccounts))]
public class UserAccounts(
    AppDbContext db,
    IConfiguration configuration,
    TimeProvider clock,
    ICurrentUser currentUser,
    ILiveEvents live,
    ILogger<UserAccounts> logger) : IUserAccounts
{
    public const string ADMIN_EMAIL_SETTING = "SCRIBEWORKS_ADMIN_EMAIL";

    // SQLite runs one writer at a time, so reading "is there an admin" and saving can't go stale between the two.
    public async Task<User> SignInAsync(string email, string name, string? photoUrl)
    {
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email);
        var isNew = user == null;
        if (user == null)
        {
            user = new User { Id = Guid.NewGuid(), Email = email, Name = name, CreatedAt = clock.GetUtcNow() };
            db.Users.Add(user);
        }
        user.Name = name;
        user.PhotoUrl = photoUrl;
        if (user.State == UserState.Pending && await IsBootstrapAdminAsync(email))
        {
            user.State = UserState.Approved;
            user.IsAdmin = true;
        }
        await db.SaveChangesAsync();
        if (isNew && user.State == UserState.Pending)
        {
            await SendLiveAsync(() => live.ToAdminsAsync(new PeopleChanged()), nameof(PeopleChanged));
        }
        return user;
    }

    public Task<User?> FindAsync(Guid id) => db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id);

    public async Task<User?> FindCurrentAsync() => currentUser.Id is { } id ? await FindAsync(id) : null;

    public async Task ApproveAsync(Guid id)
    {
        var user = await GetAsync(id);
        user.State = UserState.Approved;
        await db.SaveChangesAsync();
        await SendStateChangedAsync(id);
    }

    public async Task RejectAsync(Guid id)
    {
        if (id == currentUser.Id)
        {
            throw new ConflictException("cannot_reject_yourself");
        }
        var user = await GetAsync(id);
        user.State = UserState.Rejected;
        user.IsAdmin = false;
        await db.SaveChangesAsync();
        await SendStateChangedAsync(id);
    }

    public async Task SetRoleAsync(Guid id, bool isAdmin)
    {
        var user = await GetAsync(id);
        user.IsAdmin = isAdmin;
        await db.SaveChangesAsync();
        await SendStateChangedAsync(id);
    }

    // The person's own screens re-read their account, and admins' screens re-read the people list.
    private async Task SendStateChangedAsync(Guid id)
    {
        await SendLiveAsync(() => live.ToPersonAsync(id, new AccountChanged()), nameof(AccountChanged));
        await SendLiveAsync(() => live.ToAdminsAsync(new PeopleChanged()), nameof(PeopleChanged));
    }

    // A screen that misses a live event reads fresh on its next load, so a send that fails is logged and the change still
    // succeeds.
    private async Task SendLiveAsync(Func<Task> send, string liveEvent)
    {
        try
        {
            await send();
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not send live event {LiveEvent}", liveEvent);
        }
    }

    private async Task<User> GetAsync(Guid id)
        => await db.Users.SingleOrDefaultAsync(u => u.Id == id) ?? throw new NotFoundException("not_found");

    private async Task<bool> IsBootstrapAdminAsync(string email)
        => string.Equals(configuration[ADMIN_EMAIL_SETTING]?.Trim(), email.Trim(), StringComparison.OrdinalIgnoreCase)
            && !await db.Users.AnyAsync(u => u.IsAdmin && u.State == UserState.Approved);
}
