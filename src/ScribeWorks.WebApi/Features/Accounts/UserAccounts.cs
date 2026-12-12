using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts.Invites;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.VoiceProfiles.Page;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Features.Accounts;

// Who may use ScribeWorks: signing in, and the changes an admin makes to a person's state.
public interface IUserAccounts
{
    // Creates or updates the person. The email equal to SCRIBEWORKS_ADMIN_EMAIL becomes an approved admin only while no
    // admin exists; anyone else starts Pending.
    Task<User> SignInAsync(string email, string name, string? photoUrl);

    // Google sign-in (C1, C2): the sign-up mode, the allowed domains and, when inviteToken is set, accepting that invite.
    // The email is Google's verified one. Nothing is created unless the outcome is SignedIn or Rejected.
    Task<SignInOutcome> SignInWithGoogleAsync(string email, string name, string? photoUrl, string? inviteToken);

    // Proxy sign-in (C9, D1, D9): the proxy's verified email, and its name when it sent one. A new email gets an account named
    // from the proxy (else the email's local part), Approved at once unless SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL is true;
    // the bootstrap admin rule applies as for Google. Sign-up mode, allowed domains and invites don't apply. A Rejected person
    // comes back as Rejected and is left alone.
    Task<SignInOutcome> SignInThroughProxyAsync(string email, string? name);

    Task<User?> FindAsync(Guid id);

    // Case-insensitive, like every other email match here.
    Task<User?> FindByEmailAsync(string email);

    // For a person who doesn't sign in with Google (the review account, TestAccountStartup): creates them Approved and not
    // admin when the email is new, approves them when Pending, and leaves anyone else as they are, so a person an admin
    // rejected stays rejected.
    Task<User> EnsureApprovedAsync(string email, string name);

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
    SignUpSettings signUp,
    IInviteService invites,
    ProxySignInSettings proxy,
    IVoiceProfiles voiceProfiles,
    ILastSeen lastSeen,
    ILogger<UserAccounts> logger) : IUserAccounts
{
    public const string ADMIN_EMAIL_SETTING = "SCRIBEWORKS_ADMIN_EMAIL";

    // SQLite runs one writer at a time, so reading "is there an admin" and saving can't go stale between the two.
    public async Task<User> SignInAsync(string email, string name, string? photoUrl)
    {
        var user = await UsersMatchingEmail(email).SingleOrDefaultAsync();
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

    public async Task<SignInOutcome> SignInWithGoogleAsync(string email, string name, string? photoUrl, string? inviteToken)
    {
        email = email.Trim().ToLowerInvariant();
        if (inviteToken != null)
        {
            return await SeenAsync(await AcceptInviteAsync(email, name, photoUrl, inviteToken));
        }
        if (!await UsersMatchingEmail(email).AnyAsync() && !await IsBootstrapAdminAsync(email))
        {
            var state = await signUp.GetAsync();
            if (IsAllowedDomain(email, state))
            {
                return await SeenAsync(new SignInOutcome(SignInResult.SignedIn, await CreateApprovedAsync(email, name, photoUrl, isAdmin: false)));
            }
            if (state.Mode == SignUpSettings.MODE_INVITE_ONLY)
            {
                return SignInOutcome.Of(SignInResult.NotInvited);
            }
        }
        return await SeenAsync(Existing(await SignInAsync(email, name, photoUrl)));
    }

    public async Task<SignInOutcome> SignInThroughProxyAsync(string email, string? name)
    {
        email = email.Trim().ToLowerInvariant();
        var user = await UsersMatchingEmail(email).SingleOrDefaultAsync();
        if (user == null)
        {
            try
            {
                return await SeenAsync(new SignInOutcome(SignInResult.SignedIn, await CreateForProxyAsync(email, name)));
            }
            catch (DbUpdateException)
            {
                // Two first requests raced (a page load fires several calls before any has a cookie); the other one won.
                db.ChangeTracker.Clear();
                user = await UsersMatchingEmail(email).SingleAsync();
            }
        }
        if (user.State == UserState.Rejected)
        {
            return new SignInOutcome(SignInResult.Rejected, user);
        }
        var changed = false;
        if (!string.IsNullOrWhiteSpace(name) && user.Name != name.Trim())
        {
            user.Name = name.Trim();
            changed = true;
        }
        if (user.State == UserState.Pending && await IsBootstrapAdminAsync(email))
        {
            user.State = UserState.Approved;
            user.IsAdmin = true;
            changed = true;
        }
        if (changed)
        {
            await db.SaveChangesAsync();
        }
        return await SeenAsync(new SignInOutcome(SignInResult.SignedIn, user));
    }

    public Task<User?> FindAsync(Guid id) => db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id);

    public Task<User?> FindByEmailAsync(string email)
        => UsersMatchingEmail(email.Trim().ToLowerInvariant()).AsNoTracking().SingleOrDefaultAsync();

    public async Task<User> EnsureApprovedAsync(string email, string name)
    {
        email = email.Trim().ToLowerInvariant();
        var user = await UsersMatchingEmail(email).SingleOrDefaultAsync();
        if (user == null)
        {
            return await CreateApprovedAsync(email, name, photoUrl: null, isAdmin: false);
        }
        if (user.State == UserState.Pending)
        {
            user.State = UserState.Approved;
            await db.SaveChangesAsync();
            await SendStateChangedAsync(user.Id);
        }
        return user;
    }

    public async Task<User?> FindCurrentAsync()
    {
        var user = currentUser.Id is { } id ? await FindAsync(id) : null;
        if (user is { State: UserState.Approved })
        {
            await lastSeen.TouchAsync(user.Id);
        }
        return user;
    }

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
        await voiceProfiles.ForgetUserAsync(id);
        await SendStateChangedAsync(id);
    }

    public async Task SetRoleAsync(Guid id, bool isAdmin)
    {
        var user = await GetAsync(id);
        user.IsAdmin = isAdmin;
        await db.SaveChangesAsync();
        await SendStateChangedAsync(id);
    }

    // C2's accept rule. The invite must be valid and for this email; then the person is created or updated as Approved with the
    // invite's role (an Approved person keeps their role) and the invite is used, in one transaction.
    private async Task<SignInOutcome> AcceptInviteAsync(string email, string name, string? photoUrl, string token)
    {
        var (invite, refusal) = await FindInviteAsync(token);
        if (invite == null)
        {
            return SignInOutcome.Of(refusal);
        }
        if (!string.Equals(invite.Email.Trim(), email, StringComparison.OrdinalIgnoreCase))
        {
            return SignInOutcome.Of(SignInResult.WrongAccount);
        }
        await using var transaction = await db.Database.BeginTransactionAsync();
        var user = await UsersMatchingEmail(email).SingleOrDefaultAsync();
        var isNew = user == null;
        if (user == null)
        {
            user = new User { Id = Guid.NewGuid(), Email = email, Name = name, CreatedAt = clock.GetUtcNow() };
            db.Users.Add(user);
        }
        user.Name = name;
        user.PhotoUrl = photoUrl;
        if (user.State != UserState.Approved)
        {
            user.State = UserState.Approved;
            user.IsAdmin = invite.IsAdmin;
        }
        await db.SaveChangesAsync();
        try
        {
            await invites.MarkUsedAsync(invite.InviteId, user.Id, token);
        }
        catch (NotFoundException)
        {
            // Re-issued, cancelled, used or expired since it was read: undo this sign-in (the transaction rolls back).
            return SignInOutcome.Of((await FindInviteAsync(token)).Refusal);
        }
        await transaction.CommitAsync();
        await SendStateChangedAsync(user.Id);
        logger.LogInformation("Invite accepted (new person: {IsNew})", isNew);
        return new SignInOutcome(SignInResult.SignedIn, user);
    }

    // The invite behind the token, or why it can't be used. A token that still reads as valid here lost a race to another accept.
    private async Task<(ValidInvite? Invite, SignInResult Refusal)> FindInviteAsync(string token)
    {
        try
        {
            return (await invites.FindValidAsync(token), SignInResult.InviteUsed);
        }
        catch (NotFoundException)
        {
            return (null, SignInResult.InviteNotFound);
        }
        catch (GoneException ex) when (ex.Message == "invite_used")
        {
            return (null, SignInResult.InviteUsed);
        }
        catch (GoneException ex) when (ex.Message == "invite_expired")
        {
            return (null, SignInResult.InviteExpired);
        }
    }

    private async Task<User> CreateApprovedAsync(string email, string name, string? photoUrl, bool isAdmin)
    {
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = email,
            Name = name,
            PhotoUrl = photoUrl,
            CreatedAt = clock.GetUtcNow(),
            State = UserState.Approved,
            IsAdmin = isAdmin,
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        await SendLiveAsync(() => live.ToAdminsAsync(new PeopleChanged()), nameof(PeopleChanged));
        return user;
    }

    private async Task<User> CreateForProxyAsync(string email, string? name)
    {
        var isAdmin = await IsBootstrapAdminAsync(email);
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = email,
            Name = string.IsNullOrWhiteSpace(name) ? email.Split('@')[0] : name.Trim(),
            CreatedAt = clock.GetUtcNow(),
            State = isAdmin || !proxy.RequireApproval ? UserState.Approved : UserState.Pending,
            IsAdmin = isAdmin,
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        await SendLiveAsync(() => live.ToAdminsAsync(new PeopleChanged()), nameof(PeopleChanged));
        return user;
    }

    private static bool IsAllowedDomain(string email, SignUpState state)
        => email.LastIndexOf('@') is >= 0 and var at && state.AllowedDomains.Contains(email[(at + 1)..]);

    // D31: a sign-in that ended as SignedIn for an Approved person counts as use.
    private async Task<SignInOutcome> SeenAsync(SignInOutcome outcome)
    {
        if (outcome is { Result: SignInResult.SignedIn, User: { State: UserState.Approved } user })
        {
            await lastSeen.TouchAsync(user.Id);
        }
        return outcome;
    }

    private static SignInOutcome Existing(User user)
        => new(user.State == UserState.Rejected ? SignInResult.Rejected : SignInResult.SignedIn, user);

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

    private IQueryable<User> UsersMatchingEmail(string email)
        => db.Database.IsNpgsql()
            ? db.Users.Where(u => u.Email.ToLower() == email.ToLower())
            : db.Users.Where(u => u.Email == email);

    private async Task<bool> IsBootstrapAdminAsync(string email)
        => string.Equals(configuration[ADMIN_EMAIL_SETTING]?.Trim(), email.Trim(), StringComparison.OrdinalIgnoreCase)
            && !await db.Users.AnyAsync(u => u.IsAdmin && u.State == UserState.Approved);
}
