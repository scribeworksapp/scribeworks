using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Admin;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Page;

// Settings > Voice profile: the page, the consent record download and delete. Takes no IUserAccounts: UserAccounts takes this
// service, so a cycle would fail at start-up.
public interface IVoiceProfiles
{
    Task<VoiceProfilePage> GetAsync();

    // The consent-record.txt text (V2) for the caller.
    Task<string> ConsentRecordAsync();

    // removeNames also takes the person's name off the recordings where their voice was matched.
    Task<VoiceProfilePage> DeleteAsync(bool removeNames = false);

    // Hard-deletes a person's profile and parts when their account is rejected, deactivated or removed.
    Task ForgetUserAsync(Guid userId);
}

[RegisterPerRequest(For = typeof(IVoiceProfiles))]
public sealed class VoiceProfiles(
    AppDbContext db,
    ICurrentUser currentUser,
    IPublicUrls urls,
    IDeviceSessions sessions,
    IVoiceEmbedder embedder,
    VoicePrints prints,
    TimeProvider clock,
    IVoiceErasure erasure,
    ISharedVoicePage shared,
    ISharedNames names,
    VoiceClients clients) : IVoiceProfiles
{
    public async Task<VoiceProfilePage> GetAsync()
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("The voice profile page needs a signed-in person.");
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        var events = await db.VoiceEvents.AsNoTracking().Where(e => e.UserId == userId).ToListAsync();
        var profile = settings.VoiceProfilesEnabled ? await db.VoiceProfiles.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == userId) : null;
        var consent = profile == null ? null : events.Single(e => e.Id == profile.ConsentId);
        var state = StateOf(settings, profile, consent, out var printReadable);
        var serverName = new Uri(urls.Base).Host;
        var remakeLabel = printReadable ? VoiceProfileRules.ModelChangedLabel : VoiceProfileRules.KeysLostLabel;

        return new VoiceProfilePage(
            state,
            state == VoiceProfileRules.OFF ? VoiceLabels.OFF : null,
            serverName,
            VoiceLabels.Retention(settings.VoiceUnusedMonths),
            profile == null ? DeletedLabelOf(events) : null,
            VoiceConsentText.For(serverName, settings.VoiceUnusedMonths, settings.VoicePolicyUrl),
            Passages.All,
            profile == null ? null : await SummaryOfAsync(userId, profile, consent!, events, settings.VoiceUnusedMonths),
            state == VoiceProfileRules.NEEDS_REMAKE ? remakeLabel : null,
            state == VoiceProfileRules.NEEDS_CONSENT ? VoiceLabels.RECONSENT : null,
            await PlacesOfAsync(userId, profile, state),
            await shared.ViewAsync(userId));
    }

    public async Task<string> ConsentRecordAsync()
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("The consent record needs a signed-in person.");
        var signatures = await db.VoiceEvents.AsNoTracking()
            .Where(e => e.UserId == userId && (e.Kind == VoiceEventKind.Consented || e.Kind == VoiceEventKind.SharedConsented))
            .ToListAsync();
        var lines = signatures.OrderBy(e => e.At).SelectMany(LinesOf);
        return string.Join('\n', lines.Prepend(ConsentRecordLine.Header)) + "\n";
    }

    public async Task<VoiceProfilePage> DeleteAsync(bool removeNames = false)
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("Deleting a voice profile needs a signed-in person.");
        var profile = await db.VoiceProfiles.SingleOrDefaultAsync(p => p.UserId == userId);
        var parts = await db.VoiceEnrolmentChunks.Where(c => c.UserId == userId).ToListAsync();

        // A voice print is biometric data, so the profile and its parts are hard-deleted, the one exception to soft delete. The
        // Deleted event is the audit trail and never holds a print.
        db.VoiceEnrolmentChunks.RemoveRange(parts);
        if (profile != null)
        {
            db.VoiceProfiles.Remove(profile);
            db.VoiceEvents.Add(new VoiceEvent { Id = Guid.NewGuid(), UserId = userId, Kind = VoiceEventKind.Deleted, At = clock.GetUtcNow(), Client = await clients.NameAsync(userId) });
        }

        await db.SaveChangesAsync();
        if (removeNames)
        {
            await names.RemoveAsync(userId);
        }

        return await GetAsync();
    }

    public Task ForgetUserAsync(Guid userId) => erasure.ForgetUserAsync(userId);

    private string StateOf(ServerSettings settings, VoiceProfile? profile, VoiceEvent? consent, out bool printReadable)
    {
        printReadable = true;
        if (!settings.VoiceProfilesEnabled)
        {
            return VoiceProfileRules.OFF;
        }

        if (profile == null)
        {
            return VoiceProfileRules.NONE;
        }

        printReadable = prints.TryUnprotect(profile.Print) != null;
        return VoiceProfileRules.StateOf(profile, consent!.PolicyUrl, settings.VoicePolicyUrl, VoiceConsentText.Version, embedder.ModelSha, printReadable);
    }

    private static string? DeletedLabelOf(List<VoiceEvent> events)
    {
        var latest = events.OrderByDescending(e => e.At).FirstOrDefault();
        return latest?.Kind == VoiceEventKind.DeletedBySwitchOff ? VoiceLabels.Deleted(latest.At) : null;
    }

    // An own signature is one line; a signature that also signed for everyone's recordings adds a second, and a signature for
    // everyone's recordings alone is that second line only.
    private static IEnumerable<string> LinesOf(VoiceEvent e)
    {
        if (e.Kind == VoiceEventKind.Consented)
        {
            yield return ConsentRecordLine.Format(new ConsentRecordRow(e.At, e.ConsentVersion ?? "", e.ConsentHash ?? "", e.SignedName ?? "", e.Locale, e.Client, e.PolicyUrl));
        }

        if (e.SharedVersion != null)
        {
            var places = string.Join("; ", SharedPlaces.Parse(e.Places));
            yield return ConsentRecordLine.Format(new ConsentRecordRow(e.At, e.SharedVersion, e.SharedHash ?? "", e.SignedName ?? "", e.Locale, e.Client, e.PolicyUrl, places));
        }
    }

    private async Task<VoiceProfileSummary> SummaryOfAsync(Guid userId, VoiceProfile profile, VoiceEvent consent, List<VoiceEvent> events, int unusedMonths)
    {
        var lastSeenAt = await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.LastSeenAt).SingleAsync();
        var signature = profile.SharedConsentId == null ? null : events.SingleOrDefault(e => e.Id == profile.SharedConsentId);
        return VoiceLabels.Summary(
            profile.CreatedAt,
            profile.SpeechMs,
            VoiceExpiry.DateOf(lastSeenAt, profile.CreatedAt, unusedMonths),
            consent.SignedName ?? "",
            consent.At,
            signature?.At,
            signature?.Id == consent.Id);
    }

    private async Task<IReadOnlyList<VoicePlace>> PlacesOfAsync(Guid userId, VoiceProfile? profile, string state)
    {
        var phones = await sessions.ListRowsAsync(userId, clients.CurrentSessionId());
        var ids = phones.Select(p => p.Id).ToList();
        var copies = await db.PhoneVoiceCopies.AsNoTracking().Where(c => ids.Contains(c.DeviceSessionId)).ToListAsync();
        return VoicePlaces.Of(
            profile?.Id.ToString("N"),
            state,
            VoiceProfileRules.IsUsable(state),
            phones,
            copies.ToDictionary(c => c.DeviceSessionId),
            clock.GetUtcNow());
    }
}
