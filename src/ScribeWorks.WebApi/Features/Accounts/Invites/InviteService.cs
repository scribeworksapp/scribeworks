using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts.Invites.Data;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// Invites (C2, D4, D13): one-time links per email. Only the token's hash is stored, and a token is never logged.
[RegisterPerRequest(For = typeof(IInviteService))]
public sealed class InviteService(AppDbContext db, TimeProvider clock, ProxySignInSettings proxy, ICurrentUser currentUser, InviteLinks links, ILiveEvents live, ILogger<InviteService> logger) : IInviteService
{
    private const int MAX_EMAILS = 50;
    public const string EXPIRES_FORMAT = "d MMM";
    private static readonly TimeSpan Validity = TimeSpan.FromDays(7);

    public async Task<InvitesCreatedView> CreateAsync(IReadOnlyList<string>? emails, string? role, string origin)
    {
        // Behind a proxy people arrive by signing in (D9), so there is nothing to invite them to.
        if (proxy.IsConfigured)
        {
            throw new ConflictException("proxy_sign_in");
        }
        if (emails is not { Count: > 0 })
        {
            throw new BadRequestException("no_emails");
        }
        if (emails.Count > MAX_EMAILS)
        {
            throw new BadRequestException("too_many_emails");
        }
        var isAdmin = RoleIsAdmin(role);
        var invitedBy = currentUser.Id ?? throw new NotFoundException("not_found");
        var now = clock.GetUtcNow();
        var created = new List<(Invite Invite, string Token)>();
        var skipped = new List<SkippedInvite>();
        var seen = new HashSet<string>();
        foreach (var raw in emails)
        {
            var email = raw?.Trim().ToLowerInvariant() ?? string.Empty;
            if (!IsValidEmail(email))
            {
                skipped.Add(new SkippedInvite(raw ?? string.Empty, "invalid_email"));
            }
            else if (await db.Users.AnyAsync(u => u.State == UserState.Approved && u.Email.ToLower() == email))
            {
                skipped.Add(new SkippedInvite(email, "already_member"));
            }
            else if (seen.Add(email))
            {
                await CancelOpenAsync(email, now);
                var token = InviteTokens.New();
                var invite = new Invite
                {
                    Id = Guid.NewGuid(),
                    Email = email,
                    IsAdmin = isAdmin,
                    TokenHash = InviteTokens.Hash(token),
                    InvitedByUserId = invitedBy,
                    CreatedAt = now,
                    ExpiresAt = now + Validity,
                };
                db.Invites.Add(invite);
                created.Add((invite, token));
            }
        }
        await db.SaveChangesAsync();
        await SendPeopleChangedAsync();
        return new InvitesCreatedView(created.Select(c => LinkFor(c.Invite, c.Token, origin)).ToList(), skipped);
    }

    public async Task<InviteLink> ReissueAsync(Guid inviteId, string origin)
    {
        var invite = await db.Invites.SingleOrDefaultAsync(i => i.Id == inviteId && i.UsedAt == null && i.CancelledAt == null)
            ?? throw new NotFoundException("not_found");
        var token = InviteTokens.New();
        invite.TokenHash = InviteTokens.Hash(token);
        invite.ExpiresAt = clock.GetUtcNow() + Validity;
        await db.SaveChangesAsync();
        await SendPeopleChangedAsync();
        return LinkFor(invite, token, origin);
    }

    public async Task CancelAsync(Guid inviteId)
    {
        var invite = await db.Invites.SingleOrDefaultAsync(i => i.Id == inviteId && i.UsedAt == null && i.CancelledAt == null)
            ?? throw new NotFoundException("not_found");
        invite.CancelledAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
        await SendPeopleChangedAsync();
    }

    public async Task SetRoleAsync(Guid inviteId, string? role)
    {
        var isAdmin = RoleIsAdmin(role);
        var invite = await db.Invites.SingleOrDefaultAsync(i => i.Id == inviteId && i.UsedAt == null && i.CancelledAt == null)
            ?? throw new NotFoundException("not_found");
        invite.IsAdmin = isAdmin;
        await db.SaveChangesAsync();
        await SendPeopleChangedAsync();
    }

    public async Task<InviteView> LookupAsync(string token)
    {
        var invite = await UsableAsync(token);
        var invitedBy = await db.Users.Where(u => u.Id == invite.InvitedByUserId).Select(u => u.Name).SingleOrDefaultAsync();
        return new InviteView(invite.Email, invite.IsAdmin ? "admin" : "member", invitedBy ?? string.Empty, Label(invite));
    }

    public async Task<ValidInvite> FindValidAsync(string token)
    {
        var invite = await UsableAsync(token);
        return new ValidInvite(invite.Id, invite.Email, invite.IsAdmin);
    }

    public async Task MarkUsedAsync(Guid inviteId, Guid userId, string token)
    {
        // No PeopleChanged here: this runs inside the sign-in transaction, and UserAccounts sends it after the commit.
        var hash = InviteTokens.Hash(token);
        var now = clock.GetUtcNow();
        // One conditional UPDATE, so the checks and the write can't be separated by a re-issue, cancel or another accept.
        var matched = await db.Invites
            .Where(i => i.Id == inviteId && i.TokenHash == hash && i.UsedAt == null && i.CancelledAt == null && i.ExpiresAt > now)
            .ExecuteUpdateAsync(set => set.SetProperty(i => i.UsedAt, now).SetProperty(i => i.UsedByUserId, userId));
        if (matched == 0)
        {
            throw new NotFoundException("not_found");
        }
    }

    // Unknown or cancelled: 404. Used: 410. Expired: 410.
    private async Task<Invite> UsableAsync(string token)
    {
        if (!InviteTokens.IsWellFormed(token))
        {
            throw new NotFoundException("invite_not_found");
        }
        var hash = InviteTokens.Hash(token);
        var invite = await db.Invites.AsNoTracking().SingleOrDefaultAsync(i => i.TokenHash == hash);
        if (invite == null || invite.CancelledAt != null)
        {
            throw new NotFoundException("invite_not_found");
        }
        if (invite.UsedAt != null)
        {
            throw new GoneException("invite_used");
        }
        if (invite.ExpiresAt <= clock.GetUtcNow())
        {
            throw new GoneException("invite_expired");
        }
        return invite;
    }

    // A second open invite for the same email replaces the first. An expired one is left alone: its link keeps answering 410.
    private async Task CancelOpenAsync(string email, DateTimeOffset now)
    {
        foreach (var open in await db.Invites.Where(i => i.Email == email && i.UsedAt == null && i.CancelledAt == null && i.ExpiresAt > now).ToListAsync())
        {
            open.CancelledAt = now;
        }
    }

    // An open People page lists the open invites and counts them, so any change to them re-reads it. A send that fails is logged
    // and the change still succeeds, as for the account events.
    private async Task SendPeopleChangedAsync()
    {
        try
        {
            await live.ToAdminsAsync(new PeopleChanged());
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not send live event {LiveEvent}", nameof(PeopleChanged));
        }
    }

    private InviteLink LinkFor(Invite invite, string token, string origin)
        => new(invite.Id, invite.Email, links.UrlFor(origin, token), Label(invite));

    private static bool RoleIsAdmin(string? role) => role switch
    {
        "admin" => true,
        "member" => false,
        _ => throw new BadRequestException("bad_role"),
    };

    private static string Label(Invite invite) => invite.ExpiresAt.UtcDateTime.ToString(EXPIRES_FORMAT, CultureInfo.InvariantCulture);

    private static bool IsValidEmail(string email)
        => email.Length > 2 && email.Count(c => c == '@') == 1 && !email.StartsWith('@') && !email.EndsWith('@') && !email.Any(char.IsWhiteSpace);
}
