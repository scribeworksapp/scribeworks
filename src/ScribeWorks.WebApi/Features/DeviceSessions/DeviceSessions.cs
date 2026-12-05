using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;
using ScribeWorks.WebApi.Features.DeviceSessions.Views;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Features.DeviceSessions;

// The device-session store: the sessions a phone signs in with and the codes the confirm page mints for it. Secrets and
// codes are kept only as SHA-256 hex and never logged. Times come from TimeProvider.
public interface IDeviceSessions
{
    // A new live session for the person, and its secret, which is returned this once and stored only as its hash.
    Task<(DeviceSession Session, string Secret)> CreateAsync(Guid userId, string deviceName);

    // The session the secret names, live or not, or null when it names none.
    Task<DeviceSession?> FindBySecretAsync(string secret);

    // The session with this id, live or not, or null when there is none.
    Task<DeviceSession?> FindAsync(Guid sessionId);

    // Marks a live session used, at most once a minute, sliding its expiry to 90 days from now. Never revives an ended or
    // expired session.
    Task TouchAsync(DeviceSession session);

    bool IsLive(DeviceSession session);

    // Ends the session with the reason. Idempotent: true only for the call that ended it, which also aborts every hub
    // connection opened with the session on this instance (contract L3).
    Task<bool> EndAsync(Guid sessionId, DeviceSessionEndReason reason);

    // The person's live sessions, newest first; Current marks currentSessionId's row.
    Task<IReadOnlyList<DeviceRow>> ListRowsAsync(Guid userId, Guid? currentSessionId = null);

    // The same live sessions as phone rows: each with the source kinds and the not-deleted recording count of the person's
    // recordings uploaded under its device name.
    Task<IReadOnlyList<PhoneRow>> ListPhonesAsync(Guid userId, Guid? currentSessionId = null);

    // A new single-use code for the person's phone, returned this once and stored only as its hash with the device name and
    // the PKCE challenge.
    Task<string> MintCodeAsync(Guid userId, string deviceName, string challenge);

    // The person and device name a code was minted for, or null for an unknown, used or expired code or a verifier that
    // doesn't match its challenge. A known code is marked used whatever the outcome.
    Task<(Guid UserId, string DeviceName)?> RedeemCodeAsync(string code, string verifier);
}

[RegisterPerRequest(For = typeof(IDeviceSessions))]
public sealed class DeviceSessions(AppDbContext db, TimeProvider clock, DeviceConnections connections, ILiveEvents live, ILogger<DeviceSessions> logger)
    : IDeviceSessions
{
    public static readonly TimeSpan LIFETIME = TimeSpan.FromDays(90);

    public static readonly TimeSpan TOUCH_INTERVAL = TimeSpan.FromMinutes(1);

    public static readonly TimeSpan CODE_LIFETIME = TimeSpan.FromMinutes(5);

    public async Task<(DeviceSession Session, string Secret)> CreateAsync(Guid userId, string deviceName)
    {
        var now = clock.GetUtcNow();
        var secret = DeviceSecrets.NewSecret();
        var session = new DeviceSession
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            DeviceName = deviceName,
            SecretHash = DeviceSecrets.Hash(secret),
            CreatedAt = now,
            LastUsedAt = now,
            ExpiresAt = now + LIFETIME,
        };
        db.DeviceSessions.Add(session);
        await db.SaveChangesAsync();
        await SendDevicesChangedAsync(userId);
        return (session, secret);
    }

    public async Task<DeviceSession?> FindBySecretAsync(string secret)
    {
        var hash = DeviceSecrets.Hash(secret);
        return await db.DeviceSessions.AsNoTracking().SingleOrDefaultAsync(s => s.SecretHash == hash);
    }

    public Task<DeviceSession?> FindAsync(Guid sessionId) => db.DeviceSessions.AsNoTracking().SingleOrDefaultAsync(s => s.Id == sessionId);

    public async Task TouchAsync(DeviceSession session)
    {
        var now = clock.GetUtcNow();
        if (now - session.LastUsedAt < TOUCH_INTERVAL || !IsLive(session))
        {
            return;
        }
        await db.DeviceSessions
            .Where(s => s.Id == session.Id && s.EndedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.LastUsedAt, now).SetProperty(s => s.ExpiresAt, now + LIFETIME));
    }

    public bool IsLive(DeviceSession session) => session.EndedAt == null && session.ExpiresAt > clock.GetUtcNow();

    public async Task<bool> EndAsync(Guid sessionId, DeviceSessionEndReason reason)
    {
        var now = clock.GetUtcNow();
        // Read before the update: a lookup that threw afterwards would turn a phone's 401 into a 500.
        var userId = await db.DeviceSessions.AsNoTracking().Where(s => s.Id == sessionId).Select(s => (Guid?)s.UserId).SingleOrDefaultAsync();
        var ended = await db.DeviceSessions
            .Where(s => s.Id == sessionId && s.EndedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.EndedAt, now).SetProperty(s => s.EndReason, (DeviceSessionEndReason?)reason));
        if (ended == 0 || userId is not { } owner)
        {
            return false;
        }
        connections.AbortSession(sessionId);
        await SendDevicesChangedAsync(owner);
        return true;
    }

    public async Task<IReadOnlyList<DeviceRow>> ListRowsAsync(Guid userId, Guid? currentSessionId = null)
    {
        var now = clock.GetUtcNow();
        var sessions = await db.DeviceSessions.AsNoTracking()
            .Where(s => s.UserId == userId && s.EndedAt == null && s.ExpiresAt > now)
            .OrderByDescending(s => s.CreatedAt).ThenBy(s => s.Id)
            .ToListAsync();
        return [.. sessions.Select(s => DeviceRow.From(s, currentSessionId))];
    }

    public async Task<IReadOnlyList<PhoneRow>> ListPhonesAsync(Guid userId, Guid? currentSessionId = null)
    {
        var rows = await ListRowsAsync(userId, currentSessionId);
        var names = rows.Select(r => r.DeviceName).Distinct().ToList();
        var counts = await db.Recordings.AsNoTracking()
            .Where(r => r.UserId == userId && r.DeletedAt == null && r.PhoneName != null && names.Contains(r.PhoneName))
            .GroupBy(r => new { r.PhoneName, r.SourceKind })
            .Select(g => new { g.Key.PhoneName, g.Key.SourceKind, Count = g.Count() })
            .ToListAsync();
        return [.. rows.Select(row =>
        {
            var own = counts.Where(c => c.PhoneName == row.DeviceName).OrderBy(c => c.SourceKind).ToList();
            return PhoneRow.From(row, [.. own.Select(c => RecordingLabels.Source(c.SourceKind))], own.Sum(c => c.Count));
        })];
    }

    public async Task<string> MintCodeAsync(Guid userId, string deviceName, string challenge)
    {
        var code = DeviceSecrets.NewCode();
        db.DeviceSignInCodes.Add(new DeviceSignInCode
        {
            CodeHash = DeviceSecrets.Hash(code),
            UserId = userId,
            DeviceName = deviceName,
            Challenge = challenge,
            CreatedAt = clock.GetUtcNow(),
        });
        await db.SaveChangesAsync();
        return code;
    }

    public async Task<(Guid UserId, string DeviceName)?> RedeemCodeAsync(string code, string verifier)
    {
        var now = clock.GetUtcNow();
        var hash = DeviceSecrets.Hash(code);
        // Marking the code used is the first write, so a second redeem of the same code, even a racing one, finds it used.
        var marked = await db.DeviceSignInCodes
            .Where(c => c.CodeHash == hash && c.UsedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(c => c.UsedAt, now));
        if (marked == 0)
        {
            return null;
        }
        var row = await db.DeviceSignInCodes.AsNoTracking().SingleAsync(c => c.CodeHash == hash);
        return now - row.CreatedAt > CODE_LIFETIME || !DeviceSecrets.ChallengeMatches(verifier, row.Challenge)
            ? null
            : (row.UserId, row.DeviceName);
    }

    // The person's open screens re-read their devices. One that misses it reads fresh on its next load, so a send that fails
    // is logged and the change still succeeds.
    private async Task SendDevicesChangedAsync(Guid userId)
    {
        try
        {
            await live.ToPersonAsync(userId, new DevicesChanged());
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not send live event {LiveEvent} to {UserId}", nameof(DevicesChanged), userId);
        }
    }
}
