using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// Reads who signed for shared matching. Only this class turns a stored print into a SharedPrint.
public interface ISharedVoiceReader
{
    // True when voice profiles and shared matching are both on.
    Task<bool> IsOnAsync();

    // The prints to compare a recording with: state everyone, profile ready, print readable, account Approved, not the owner, and
    // no decline for this recording. Ordered by user id, so a tie never depends on the database.
    Task<IReadOnlyList<SharedPrint>> PrintsForAsync(Guid recordingId, Guid ownerId, CancellationToken ct = default);

    // Of these people, those whose signature stands (everyone or paused). It decides who others may see a mark for.
    Task<IReadOnlySet<Guid>> SignedAsync(IReadOnlyCollection<Guid> userIds);

    Task<SharedCounts> CountsAsync();
}

[RegisterPerRequest(For = typeof(ISharedVoiceReader))]
public sealed class SharedVoiceReader(AppDbContext db, VoicePrints prints, IVoiceEmbedder embedder) : ISharedVoiceReader
{
    public async Task<bool> IsOnAsync()
    {
        var settings = await SettingsAsync();
        return settings.VoiceProfilesEnabled && settings.SharedMatchingEnabled;
    }

    public async Task<IReadOnlyList<SharedPrint>> PrintsForAsync(Guid recordingId, Guid ownerId, CancellationToken ct = default)
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID, ct);
        if (!settings.VoiceProfilesEnabled || !settings.SharedMatchingEnabled)
        {
            return [];
        }

        var declined = db.VoiceDeclines.Where(d => d.RecordingId == recordingId).Select(d => d.UserId);
        var profiles = await db.VoiceProfiles.AsNoTracking()
            .Where(p => p.SharedConsentId != null && p.UserId != ownerId && !declined.Contains(p.UserId))
            .Join(db.Users.AsNoTracking().Where(u => u.State == UserState.Approved), p => p.UserId, u => u.Id, (p, u) => new { Profile = p, u.Name })
            .OrderBy(x => x.Profile.UserId)
            .ToListAsync(ct);
        var consents = await ConsentsAsync(profiles.SelectMany(x => new[] { x.Profile.ConsentId, x.Profile.SharedConsentId!.Value }), ct);
        var result = new List<SharedPrint>();
        foreach (var (profile, name) in profiles.Select(x => (x.Profile, x.Name)))
        {
            var shared = consents.GetValueOrDefault(profile.SharedConsentId!.Value);
            if (SharedVoiceRules.StateOf(true, shared, settings.VoicePolicyUrl) != SharedVoiceRules.EVERYONE)
            {
                continue;
            }

            var print = prints.TryUnprotect(profile.Print);
            var own = VoiceProfileRules.StateOf(profile, consents.GetValueOrDefault(profile.ConsentId)?.PolicyUrl, settings.VoicePolicyUrl, VoiceConsentText.Version, embedder.ModelSha, print != null);
            if (print != null && VoiceProfileRules.IsUsable(own))
            {
                result.Add(new SharedPrint(profile.UserId, name, profile.ModelSha, print));
            }
        }

        return result;
    }

    public async Task<IReadOnlySet<Guid>> SignedAsync(IReadOnlyCollection<Guid> userIds)
    {
        if (userIds.Count == 0)
        {
            return new HashSet<Guid>();
        }

        var settings = await SettingsAsync();
        var profiles = await db.VoiceProfiles.AsNoTracking().Where(p => p.SharedConsentId != null && userIds.Contains(p.UserId)).ToListAsync();
        return await StandingAsync(profiles, settings);
    }

    public async Task<SharedCounts> CountsAsync()
    {
        var settings = await SettingsAsync();
        var approved = db.Users.AsNoTracking().Where(u => u.State == UserState.Approved).Select(u => u.Id);
        var people = await approved.CountAsync();
        var profiles = await db.VoiceProfiles.AsNoTracking().Where(p => approved.Contains(p.UserId)).ToListAsync();
        var signed = await StandingAsync(profiles.Where(p => p.SharedConsentId != null).ToList(), settings);
        return new SharedCounts(profiles.Count, signed.Count, people);
    }

    private async Task<HashSet<Guid>> StandingAsync(IReadOnlyList<VoiceProfile> profiles, ServerSettings settings)
    {
        var consents = await ConsentsAsync(profiles.Select(p => p.SharedConsentId!.Value), CancellationToken.None);
        var on = settings.VoiceProfilesEnabled && settings.SharedMatchingEnabled;
        return profiles
            .Where(p => SharedVoiceRules.Stands(SharedVoiceRules.StateOf(on, consents.GetValueOrDefault(p.SharedConsentId!.Value), settings.VoicePolicyUrl)))
            .Select(p => p.UserId)
            .ToHashSet();
    }

    private async Task<Dictionary<Guid, VoiceEvent>> ConsentsAsync(IEnumerable<Guid> ids, CancellationToken ct)
    {
        var wanted = ids.Distinct().ToList();
        return await db.VoiceEvents.AsNoTracking().Where(e => wanted.Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);
    }

    private Task<ServerSettings> SettingsAsync() => db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
}
