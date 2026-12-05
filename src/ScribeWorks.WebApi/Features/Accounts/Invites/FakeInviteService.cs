using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.WebUtilities;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// S1135 flags the placeholder marker below as an error; it stays until the real invite service replaces this fake.
#pragma warning disable S1135
// TODO: replace the placeholder: an in-memory stand-in that keeps what was created so lookup, re-issue and cancel behave, but
// loses it on restart and never checks whether the email already has an account.
[RegisterSingleton(For = typeof(IInviteService))]
public sealed class FakeInviteService(TimeProvider clock, InviteLinks links) : IInviteService
{
    private const int MAX_EMAILS = 50;
    private const string EXPIRES_FORMAT = "d MMM";
    private static readonly TimeSpan Validity = TimeSpan.FromDays(7);

    private readonly ConcurrentDictionary<Guid, Stored> _invites = new();

    public Task<InvitesCreatedView> CreateAsync(IReadOnlyList<string>? emails, string? role, string origin)
    {
        if (emails is not { Count: > 0 })
        {
            throw new BadRequestException("no_emails");
        }
        if (emails.Count > MAX_EMAILS)
        {
            throw new BadRequestException("too_many_emails");
        }
        var isAdmin = role switch
        {
            "admin" => true,
            "member" => false,
            _ => throw new BadRequestException("bad_role"),
        };
        var created = new List<InviteLink>();
        var skipped = new List<SkippedInvite>();
        foreach (var raw in emails)
        {
            var email = raw?.Trim().ToLowerInvariant() ?? string.Empty;
            if (!email.Contains('@') || email.StartsWith('@') || email.EndsWith('@'))
            {
                skipped.Add(new SkippedInvite(raw ?? string.Empty, "invalid_email"));
                continue;
            }
            var id = Guid.NewGuid();
            var invite = new Stored(email, isAdmin, NewToken(), clock.GetUtcNow() + Validity);
            _invites[id] = invite;
            created.Add(LinkFor(id, invite, origin));
        }
        return Task.FromResult(new InvitesCreatedView(created, skipped));
    }

    public Task<InviteLink> ReissueAsync(Guid inviteId, string origin)
    {
        var invite = Open(inviteId);
        invite.Token = NewToken();
        return Task.FromResult(LinkFor(inviteId, invite, origin));
    }

    public Task CancelAsync(Guid inviteId)
    {
        Open(inviteId).Cancelled = true;
        return Task.CompletedTask;
    }

    public Task<InviteView> LookupAsync(string token)
    {
        var (_, invite) = Usable(token);
        return Task.FromResult(new InviteView(invite.Email, invite.IsAdmin ? "admin" : "member", "Admin", Label(invite)));
    }

    public Task<ValidInvite> FindValidAsync(string token)
    {
        var (id, invite) = Usable(token);
        return Task.FromResult(new ValidInvite(id, invite.Email, invite.IsAdmin));
    }

    public Task MarkUsedAsync(Guid inviteId, Guid userId)
    {
        Open(inviteId).Used = true;
        return Task.CompletedTask;
    }

    private Stored Open(Guid inviteId)
        => _invites.TryGetValue(inviteId, out var invite) && !invite.Cancelled && !invite.Used
            ? invite
            : throw new NotFoundException("not_found");

    private (Guid Id, Stored Invite) Usable(string token)
    {
        var found = _invites.Where(i => i.Value.Token == token).Select(i => (i.Key, i.Value)).ToList();
        if (found.Count == 0 || found[0].Value.Cancelled)
        {
            throw new NotFoundException("invite_not_found");
        }
        var (id, invite) = found[0];
        if (invite.Used)
        {
            throw new GoneException("invite_used");
        }
        if (invite.ExpiresAt <= clock.GetUtcNow())
        {
            throw new GoneException("invite_expired");
        }
        return (id, invite);
    }

    private InviteLink LinkFor(Guid id, Stored invite, string origin)
        => new(id, invite.Email, links.UrlFor(origin, invite.Token), Label(invite));

    private static string Label(Stored invite) => invite.ExpiresAt.UtcDateTime.ToString(EXPIRES_FORMAT, CultureInfo.InvariantCulture);

    private static string NewToken() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

    private sealed class Stored(string email, bool isAdmin, string token, DateTimeOffset expiresAt)
    {
        public string Email { get; } = email;
        public bool IsAdmin { get; } = isAdmin;
        public string Token { get; set; } = token;
        public DateTimeOffset ExpiresAt { get; } = expiresAt;
        public bool Cancelled { get; set; }
        public bool Used { get; set; }
    }
}
