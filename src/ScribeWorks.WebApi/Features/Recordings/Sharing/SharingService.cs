using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings.Sharing;

// The owner's side of sharing a recording (C5), over RecordingShare rows and the recording's LinkScope. Owner only: anyone
// else, and a deleted recording, is 404. Via rules: adding a person makes the row Via = Person and un-revokes it; going back
// to "people" revokes Link rows only; a visit under a server-wide link makes the Link row (RecordingAccess).
[RegisterPerRequest(For = typeof(ISharingService))]
public class SharingService(AppDbContext db, ICurrentUser currentUser, IPeopleDirectory people, TimeProvider clock, IConfiguration configuration) : ISharingService
{
    public async Task<SharingView> GetAsync(Guid recordingId, string origin)
    {
        var recording = await RequireOwnerAsync(recordingId);
        return await ViewOfAsync(recording, origin);
    }

    public async Task<SharingView> AddPeopleAsync(Guid recordingId, IReadOnlyList<Guid> userIds, string origin)
    {
        var recording = await RequireOwnerAsync(recordingId);
        var ids = userIds.Distinct().ToList();
        var shareable = await people.ShareableAsync(ids);
        if (ids.Any(id => !shareable.ContainsKey(id)))
        {
            throw new BadRequestException("invalid_person");
        }

        var now = clock.GetUtcNow();
        var rows = await db.RecordingShares.Where(s => s.RecordingId == recordingId && ids.Contains(s.UserId)).ToDictionaryAsync(s => s.UserId);
        foreach (var id in ids)
        {
            if (!rows.TryGetValue(id, out var row))
            {
                db.RecordingShares.Add(new RecordingShare { Id = Guid.NewGuid(), RecordingId = recordingId, UserId = id, Via = ShareVia.Person, CreatedAt = now });
            }
            else if (row.RevokedAt != null)
            {
                // Shared again after being removed: a fresh share, so it is added today and not yet opened or hidden.
                row.Via = ShareVia.Person;
                row.RevokedAt = null;
                row.CreatedAt = now;
                row.LastOpenedAt = null;
                row.HiddenAt = null;
            }
            else
            {
                row.Via = ShareVia.Person;
            }
        }

        await db.SaveChangesAsync();
        return await ViewOfAsync(recording, origin);
    }

    public async Task<SharingView> RemovePersonAsync(Guid recordingId, Guid userId, string origin)
    {
        var recording = await RequireOwnerAsync(recordingId);
        var row = await db.RecordingShares.SingleOrDefaultAsync(s => s.RecordingId == recordingId && s.UserId == userId && s.Via == ShareVia.Person && s.RevokedAt == null);
        if (row != null)
        {
            row.RevokedAt = clock.GetUtcNow();
            await db.SaveChangesAsync();
        }

        return await ViewOfAsync(recording, origin);
    }

    public async Task<SharingView> SetLinkScopeAsync(Guid recordingId, string scope, string origin)
    {
        var recording = await RequireOwnerAsync(recordingId);
        var parsed = scope switch
        {
            "people" => LinkScope.People,
            "server" => LinkScope.Server,
            "public" => throw new BadRequestException("public_links_off"),
            _ => throw new BadRequestException("bad_scope"),
        };

        recording.LinkScope = parsed;
        if (parsed == LinkScope.People)
        {
            await RevokeActiveAsync(recordingId, ShareVia.Link);
        }

        await db.SaveChangesAsync();
        return await ViewOfAsync(recording, origin);
    }

    public async Task<SharingView> StopAsync(Guid recordingId, string origin)
    {
        var recording = await RequireOwnerAsync(recordingId);
        recording.LinkScope = LinkScope.People;
        await RevokeActiveAsync(recordingId, via: null);
        await db.SaveChangesAsync();
        return await ViewOfAsync(recording, origin);
    }

    private async Task RevokeActiveAsync(Guid recordingId, ShareVia? via)
    {
        var now = clock.GetUtcNow();
        var rows = await db.RecordingShares.Where(s => s.RecordingId == recordingId && s.RevokedAt == null && (via == null || s.Via == via)).ToListAsync();
        foreach (var row in rows)
        {
            row.RevokedAt = now;
        }
    }

    private async Task<SharingView> ViewOfAsync(Recording recording, string origin)
    {
        var now = clock.GetUtcNow();
        var shares = await db.RecordingShares.AsNoTracking()
            .Where(s => s.RecordingId == recording.Id && s.Via == ShareVia.Person && s.RevokedAt == null)
            .Join(db.Users, s => s.UserId, u => u.Id, (s, u) => new { Share = s, User = u })
            .OrderBy(x => x.Share.CreatedAt).ThenBy(x => x.User.Email)
            .ToListAsync();
        var views = shares
            .Select(x => new SharedPersonView(x.User.Id, x.User.Name, x.User.Email, x.User.PhotoUrl, "view", SharingLabels.Added(x.Share.CreatedAt, now), SharingLabels.Opened(x.Share.LastOpenedAt, now)))
            .ToList();
        var url = $"{(configuration[DeviceSignIn.PUBLIC_URL_SETTING] ?? origin).TrimEnd('/')}/recordings/{recording.Id}";
        return new SharingView(recording.LinkScope == LinkScope.Server ? "server" : "people", false, url, views);
    }

    private async Task<Recording> RequireOwnerAsync(Guid recordingId)
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("Sharing is always reached by a signed-in person.");
        return await db.Recordings.SingleOrDefaultAsync(r => r.Id == recordingId && r.UserId == userId && r.DeletedAt == null)
            ?? throw new NotFoundException("not_found");
    }
}
