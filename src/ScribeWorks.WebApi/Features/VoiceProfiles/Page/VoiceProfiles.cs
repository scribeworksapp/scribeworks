using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.VoiceProfiles.Admin;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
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

    Task<VoiceProfilePage> DeleteAsync();

    // Hard-deletes a person's profile and parts when their account is rejected, deactivated or removed.
    Task ForgetUserAsync(Guid userId);
}

#pragma warning disable S1135 // the plan asks for a plain TODO on every stub
// TODO: build the whole page (labels, profile summary, places, remake and re-consent states), the consent record and delete.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IVoiceProfiles))]
public sealed class VoiceProfiles(AppDbContext db, ICurrentUser currentUser, IPublicUrls urls, IVoiceErasure erasure) : IVoiceProfiles
{
    public async Task<VoiceProfilePage> GetAsync()
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        var userId = currentUser.Id;
        var hasProfile = settings.VoiceProfilesEnabled && await db.VoiceProfiles.AnyAsync(p => p.UserId == userId);
        var serverName = new Uri(urls.Base).Host;
        var state = hasProfile ? VoiceProfileRules.READY : VoiceProfileRules.NONE;
        return new VoiceProfilePage(
            settings.VoiceProfilesEnabled ? state : VoiceProfileRules.OFF,
            settings.VoiceProfilesEnabled ? null : "Voice profiles are turned off on this server.",
            serverName,
            $"Deleted automatically if you don't sign in for {settings.VoiceUnusedMonths} months.",
            null,
            VoiceConsentText.For(serverName, settings.VoiceUnusedMonths, settings.VoicePolicyUrl),
            Passages.All,
            hasProfile ? new VoiceProfileSummary("Made recently", "Read a passage", "Deleted if you don't sign in", "Signed") : null,
            null,
            null,
            []);
    }

    public Task<string> ConsentRecordAsync() => Task.FromResult(ConsentRecordLine.Header + "\n");

    public Task<VoiceProfilePage> DeleteAsync() => GetAsync();

    public Task ForgetUserAsync(Guid userId) => erasure.ForgetUserAsync(userId);
}
