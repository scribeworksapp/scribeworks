using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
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
}

[RegisterPerRequest(For = typeof(IUserAccounts))]
public class UserAccounts(AppDbContext db, IConfiguration configuration, TimeProvider clock, ICurrentUser currentUser) : IUserAccounts
{
    public const string ADMIN_EMAIL_SETTING = "SCRIBEWORKS_ADMIN_EMAIL";

    // SQLite runs one writer at a time, so reading "is there an admin" and saving can't go stale between the two.
    public async Task<User> SignInAsync(string email, string name, string? photoUrl)
    {
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == email);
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
        return user;
    }

    public Task<User?> FindAsync(Guid id) => db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id);

    public async Task<User?> FindCurrentAsync() => currentUser.Id is { } id ? await FindAsync(id) : null;

    public async Task ApproveAsync(Guid id)
    {
        var user = await GetAsync(id);
        user.State = UserState.Approved;
        await db.SaveChangesAsync();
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
    }

    private async Task<User> GetAsync(Guid id)
        => await db.Users.SingleOrDefaultAsync(u => u.Id == id) ?? throw new NotFoundException("not_found");

    private async Task<bool> IsBootstrapAdminAsync(string email)
        => string.Equals(configuration[ADMIN_EMAIL_SETTING]?.Trim(), email.Trim(), StringComparison.OrdinalIgnoreCase)
            && !await db.Users.AnyAsync(u => u.IsAdmin && u.State == UserState.Approved);
}
