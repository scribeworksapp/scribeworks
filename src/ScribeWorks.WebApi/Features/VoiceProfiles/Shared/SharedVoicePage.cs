using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Page;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// The "Where you're named" choice (W4, W7, W8b). Takes no IVoiceProfiles: the page reads this while it is built.
[RegisterPerRequest(For = typeof(ISharedVoicePage))]
public sealed class SharedVoicePage(AppDbContext db, IPublicUrls urls, ISharedNames names) : ISharedVoicePage
{
    public async Task<SharedVoiceView?> ViewAsync(Guid userId)
    {
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.VoiceProfilesEnabled)
        {
            return null;
        }

        var signedWith = await db.VoiceProfiles.AsNoTracking().Where(p => p.UserId == userId).Select(p => p.SharedConsentId).SingleOrDefaultAsync();
        var consent = signedWith == null ? null : await db.VoiceEvents.AsNoTracking().SingleOrDefaultAsync(e => e.Id == signedWith);
        var state = SharedVoiceRules.StateOf(settings.SharedMatchingEnabled, consent, settings.VoicePolicyUrl);
        if (state == SharedVoiceRules.OWN && !settings.SharedMatchingEnabled)
        {
            return null;
        }

        var people = await db.Users.AsNoTracking().CountAsync(u => u.State == UserState.Approved);
        var serverName = new Uri(urls.Base).Host;
        var places = SharedPlaces.Phrase(SharedPlaces.Parse(settings.SharedMatchingPlaces));
        return new SharedVoiceView(
            state,
            VoiceLabels.OWN_RECORDINGS,
            SharedVoiceRules.Stands(state) ? VoiceLabels.EveryoneRecordings(people - 1) : VoiceLabels.EVERYONE_UNSIGNED,
            state switch
            {
                SharedVoiceRules.PAUSED => VoiceLabels.SHARED_PAUSED,
                SharedVoiceRules.NEEDS_CONSENT => VoiceLabels.SHARED_CHANGED,
                _ => null,
            },
            await names.NamedAsync(userId),
            SharedConsentText.For(serverName, settings.VoiceUnusedMonths, people, places, settings.VoicePolicyUrl));
    }
}
