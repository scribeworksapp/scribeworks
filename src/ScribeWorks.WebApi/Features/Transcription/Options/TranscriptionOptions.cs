using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Transcription.Admin;
using ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Features.Transcription.Requests;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Transcription.Options;

// What the phone may offer this person (K6). Local models appear while the admin's switch is on; hosted ones also need the cloud
// switch and a provider that still exists. The default is whatever SpeechModelChoice would use for this person, so the phone's
// "default" and the model a recording really gets can't differ.
[RegisterPerRequest(For = typeof(ITranscriptionOptions))]
public class TranscriptionOptions(
    AppDbContext db,
    ICurrentUser currentUser,
    TimeProvider clock,
    IProviderStore providers,
    IPublicUrls publicUrls,
    ISpeechModelChoice choice) : ITranscriptionOptions
{
    public const string OFF_LABEL = "Your admin hasn't turned on server transcription.";

    public const string NOTHING_OFFERED_LABEL = "Your admin hasn't offered a speech model on the server yet.";

    public async Task<TranscriptionOptionsView> ViewAsync()
    {
        var host = Uri.TryCreate(publicUrls.Base, UriKind.Absolute, out var uri) ? uri.Host : publicUrls.Base;
        var settings = await db.ServerSettings.AsNoTracking().SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        if (!settings.ServerTranscriptionEnabled)
        {
            return new TranscriptionOptionsView(false, OFF_LABEL, host, null, []);
        }

        var offers = await db.SpeechModelOffers.AsNoTracking().Where(o => o.Offered && o.DeletedAt == null).ToListAsync();
        var userId = currentUser.Id ?? throw new UnauthorizedException("Sign in first.");
        var agreed = (await db.CloudSpeechConsents.AsNoTracking().Where(c => c.UserId == userId).Select(c => c.ProviderId).ToListAsync()).ToHashSet();
        var known = (await providers.ListAsync(CancellationToken.None)).ToDictionary(p => p.Id);

        var models = new List<(SpeechModelOffer Offer, SpeechModelOptionView View)>();
        foreach (var offer in offers.OrderBy(o => o.IsCloud).ThenBy(o => o.AddedAt).ThenBy(o => o.Ref, StringComparer.Ordinal))
        {
            var view = offer.IsCloud
                ? CloudOption(offer, settings.CloudSpeechAllowed, known, agreed)
                : LocalOption(offer);
            if (view is not null)
            {
                models.Add((offer, view));
            }
        }

        if (models.Count == 0)
        {
            return new TranscriptionOptionsView(false, NOTHING_OFFERED_LABEL, host, null, []);
        }

        var defaultRef = await DefaultAsync();
        return new TranscriptionOptionsView(
            true,
            null,
            host,
            models.Any(m => m.Offer.Ref == defaultRef) ? defaultRef : null,
            [.. models.Select(m => m.View with { IsDefault = m.Offer.Ref == defaultRef })]);
    }

    public async Task<TranscriptionOptionsView> ConsentAsync(Guid providerId)
    {
        var userId = currentUser.Id ?? throw new UnauthorizedException("Sign in first.");
        var provider = await providers.GetAsync(providerId, CancellationToken.None);
        if (provider is null || !CloudSpeechLabels.CanTranscribe(provider))
        {
            throw new NotFoundException("There is no such provider.");
        }

        if (!await db.CloudSpeechConsents.AnyAsync(c => c.UserId == userId && c.ProviderId == providerId))
        {
            db.CloudSpeechConsents.Add(new CloudSpeechConsent { UserId = userId, ProviderId = providerId, At = clock.GetUtcNow() });
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException exception) when (exception.IsUniqueViolation())
            {
                // The person agreed twice at the same moment, so they agreed.
                db.ChangeTracker.Clear();
            }
        }

        return await ViewAsync();
    }

    // The model a recording made now, with no model asked for, would get. Null when this person can use none yet.
    private async Task<string?> DefaultAsync()
    {
        try
        {
            return (await choice.ChooseAsync(null)).Ref;
        }
        catch (ConflictException exception) when (exception.Message == SpeechModelChoice.OFF)
        {
            return null;
        }
    }

    private static SpeechModelOptionView? LocalOption(SpeechModelOffer offer)
    {
        var model = SpeechModelCatalog.Find(offer.ModelId);
        return model is null
            ? null
            : new SpeechModelOptionView(
                offer.Ref,
                model.Name,
                "server",
                null,
                null,
                $"{SizeLabels.Size(model.SizeBytes)} · {model.LanguagesLabel}",
                model.Languages,
                false,
                false,
                null,
                false);
    }

    private static SpeechModelOptionView? CloudOption(SpeechModelOffer offer, bool allowed, Dictionary<Guid, ProviderRecord> known, HashSet<Guid> agreed)
    {
        if (!allowed || offer.ProviderId is not { } providerId || !known.TryGetValue(providerId, out var provider))
        {
            return null;
        }

        var parts = new List<string>();
        if (offer.PriceLabel is { } price)
        {
            parts.Add(CloudSpeechLabels.PhonePrice(price));
        }

        parts.Add(CloudSpeechLabels.LanguagesLabel(offer.ModelId));
        parts.Add($"through {provider.Name}");
        return new SpeechModelOptionView(
            offer.Ref,
            offer.Label,
            "cloud",
            provider.Name,
            CloudSpeechLabels.Host(provider),
            string.Join(" · ", parts),
            CloudSpeechLabels.Languages(offer.ModelId),
            false,
            !agreed.Contains(providerId),
            CloudSpeechLabels.PolicyUrl(provider),
            CloudSpeechLabels.PassesOn(provider));
    }
}
