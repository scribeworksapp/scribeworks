using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Page;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

// Signing for shared matching with the profile already made, and going back to My recordings only. The print is never touched.
[RegisterPerRequest(For = typeof(ISharedVoice))]
public sealed class SharedVoice(
    AppDbContext db,
    ICurrentUser currentUser,
    VoiceGuard guard,
    VoicePrints prints,
    IVoiceEmbedder embedder,
    IVoiceProfiles profiles,
    ISharedNames names,
    IPublicUrls urls,
    VoiceClients clients,
    TimeProvider clock) : ISharedVoice
{
    public async Task<VoiceProfilePage> SignAsync(SharedConsentRequest request)
    {
        await guard.RequireOnAsync();
        SharedSigning.RequireSigned(request.Version, request.Agreed, request.LivesOutside);
        var signedName = request.SignedName?.Trim();
        if (string.IsNullOrEmpty(signedName))
        {
            throw new BadRequestException(VoiceErrors.CONSENT_INCOMPLETE);
        }

        var locale = string.IsNullOrWhiteSpace(request.Locale) ? null : request.Locale.Trim();
        var client = request.Client?.Trim();
        if (string.IsNullOrEmpty(client)
            || client.Length > VoiceEvent.CLIENT_MAX
            || signedName.Length > VoiceEvent.SIGNED_NAME_MAX
            || locale?.Length > VoiceEvent.LOCALE_MAX)
        {
            throw new BadRequestException(VoiceErrors.INVALID_REQUEST);
        }

        var userId = currentUser.Id!.Value;
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        var profile = await db.VoiceProfiles.SingleOrDefaultAsync(p => p.UserId == userId);
        SharedSigning.RequireMaySign(settings, profile?.SharedConsentId != null);
        if (profile is null || !await IsReadyAsync(profile, settings))
        {
            throw new ConflictException(VoiceErrors.NO_PROFILE);
        }

        var signature = new VoiceEvent
        {
            Id = Guid.CreateVersion7(clock.GetUtcNow()),
            UserId = userId,
            Kind = VoiceEventKind.SharedConsented,
            At = clock.GetUtcNow(),
            Client = client,
            SignedName = signedName,
            Locale = locale,
            PolicyUrl = settings.VoicePolicyUrl,
        };
        SharedSigning.Stamp(signature, settings, new Uri(urls.Base).Host);
        await using var transaction = await db.Database.BeginTransactionAsync();
        db.VoiceEvents.Add(signature);
        profile.SharedConsentId = signature.Id;
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return await profiles.GetAsync();
    }

    public async Task<VoiceProfilePage> OwnOnlyAsync(OwnOnlyRequest request)
    {
        await guard.RequireOnAsync();
        var userId = currentUser.Id!.Value;
        var profile = await db.VoiceProfiles.SingleOrDefaultAsync(p => p.UserId == userId) ?? throw new ConflictException(VoiceErrors.NO_PROFILE);
        if (profile.SharedConsentId != null)
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            profile.SharedConsentId = null;
            db.VoiceEvents.Add(new VoiceEvent
            {
                Id = Guid.CreateVersion7(clock.GetUtcNow()),
                UserId = userId,
                Kind = VoiceEventKind.SharedStopped,
                At = clock.GetUtcNow(),
                Client = await clients.NameAsync(userId),
            });
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }

        if (request.RemoveNames)
        {
            await names.RemoveAsync(userId);
        }

        return await profiles.GetAsync();
    }

    // The profile is ready under the profile rules: this consent version and policy address, this model, a print the server can read.
    private async Task<bool> IsReadyAsync(VoiceProfile profile, ServerSettings settings)
    {
        var consentPolicyUrl = await db.VoiceEvents.AsNoTracking().Where(e => e.Id == profile.ConsentId).Select(e => e.PolicyUrl).SingleOrDefaultAsync();
        var readable = prints.TryUnprotect(profile.Print) != null;
        var state = VoiceProfileRules.StateOf(profile, consentPolicyUrl, settings.VoicePolicyUrl, VoiceConsentText.Version, embedder.ModelSha, readable);
        return VoiceProfileRules.IsUsable(state);
    }
}
