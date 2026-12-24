using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Transcription.Admin.Cloud;

// Settings › Transcription, the hosted side: the switch, the models an admin added from a provider's list, and the providers to
// pick from. Writes that two admins can make at once are one statement, or a key that makes the second one a no-op; a removed
// model keeps its row, and adding it back brings that row back.
[RegisterPerRequest(For = typeof(ICloudSpeechAdmin))]
public class CloudSpeechAdmin(
    AppDbContext db,
    TimeProvider clock,
    IProviderStore providers,
    CloudSpeechModelLists lists,
    ILiveEvents live,
    ILogger<CloudSpeechAdmin> logger) : ICloudSpeechAdmin
{
    private const string UNKNOWN_PROVIDER = "Removed provider";

    public async Task<IReadOnlyList<CloudModelRowView>> RowsAsync()
    {
        var offers = await db.SpeechModelOffers.AsNoTracking().Where(o => o.IsCloud && o.DeletedAt == null).ToListAsync();
        var names = (await providers.ListAsync(CancellationToken.None)).ToDictionary(p => p.Id, p => p.Name);
        return
        [
            .. offers
                .OrderBy(o => o.AddedAt)
                .ThenBy(o => o.Ref, StringComparer.Ordinal)
                .Select(o => new CloudModelRowView(
                    o.Ref,
                    o.ProviderId ?? Guid.Empty,
                    o.ProviderId is { } id && names.TryGetValue(id, out var name) ? name : UNKNOWN_PROVIDER,
                    o.ModelId,
                    o.Label,
                    CloudSpeechLabels.LanguagesLabel(o.ModelId),
                    o.PriceLabel,
                    o.Offered,
                    o.Offered && o.IsDefault)),
        ];
    }

    public Task<bool> AllowedAsync() => db.ServerSettings.AsNoTracking().Where(s => s.Id == ServerSettings.ROW_ID).Select(s => s.CloudSpeechAllowed).SingleAsync();

    public async Task<IReadOnlyList<SpeechProviderView>> ProvidersAsync()
        => [.. (await providers.ListAsync(CancellationToken.None)).Where(CloudSpeechLabels.CanTranscribe).Select(p => new SpeechProviderView(p.Id, p.Name, CloudSpeechLabels.KindLabel(p), CloudSpeechLabels.Host(p)))];

    public async Task SetAllowedAsync(bool allowed)
    {
        var now = clock.GetUtcNow();

        // One statement, and only when the answer changes, so the stamp is when it last changed.
        var changed = await db.ServerSettings
            .Where(s => s.Id == ServerSettings.ROW_ID && s.CloudSpeechAllowed != allowed)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.CloudSpeechAllowed, allowed).SetProperty(s => s.CloudSpeechChangedAt, now));
        if (changed > 0)
        {
            await TellAdminsAsync();
        }
    }

    public async Task<IReadOnlyList<AvailableCloudModelView>> AvailableAsync(Guid providerId)
    {
        var provider = await SpeechProviderAsync(providerId);
        var listed = await lists.ListAsync(provider, CancellationToken.None);
        var added = await AddedAsync(providerId);
        return [.. listed.Select(m => new AvailableCloudModelView(m.Id, m.Label, DetailOf(m), m.PriceLabel, added.Contains(m.Id)))];
    }

    public async Task AddAsync(Guid providerId, string modelId)
    {
        var id = (modelId ?? string.Empty).Trim();
        if (id.Length == 0 || id.Length > SpeechModelOffer.MODEL_ID_MAX || id.Any(char.IsControl))
        {
            throw new BadRequestException("Give the id of a speech model the provider has.", "modelId");
        }

        var provider = await SpeechProviderAsync(providerId);
        var key = SpeechModelRef.Cloud(providerId, id).ToString();
        var (label, price) = await LookUpAsync(provider, id);
        var now = clock.GetUtcNow();

        // A model that was removed has its row still. It comes back in one statement, not offered and not the default.
        var revived = await db.SpeechModelOffers.Where(o => o.Ref == key && o.DeletedAt != null).ExecuteUpdateAsync(set => set
            .SetProperty(o => o.DeletedAt, (DateTimeOffset?)null)
            .SetProperty(o => o.Label, label)
            .SetProperty(o => o.PriceLabel, price)
            .SetProperty(o => o.AddedAt, now)
            .SetProperty(o => o.Offered, false)
            .SetProperty(o => o.IsDefault, false));
        if (revived > 0)
        {
            await TellAdminsAsync();
            return;
        }

        if (await db.SpeechModelOffers.AnyAsync(o => o.Ref == key))
        {
            return;
        }

        db.SpeechModelOffers.Add(new SpeechModelOffer { Ref = key, IsCloud = true, ProviderId = providerId, ModelId = id, Label = label, PriceLabel = price, AddedAt = now });
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            // Another admin added this model at the same moment, so it is added.
            db.ChangeTracker.Clear();
            return;
        }

        await TellAdminsAsync();
    }

    public async Task RemoveAsync(string modelRef)
    {
        if (!SpeechModelRef.TryParse(modelRef, out var parsed) || !parsed.IsCloud)
        {
            throw new NotFoundException("There is no such cloud speech model.");
        }

        var key = parsed.ToString();
        var now = clock.GetUtcNow();

        // One statement, whatever this request read before: a model another admin made the default meanwhile loses that too.
        var removed = await db.SpeechModelOffers.Where(o => o.Ref == key && o.DeletedAt == null).ExecuteUpdateAsync(set => set
            .SetProperty(o => o.DeletedAt, now)
            .SetProperty(o => o.Offered, false)
            .SetProperty(o => o.IsDefault, false));
        if (removed > 0)
        {
            await TellAdminsAsync();
        }
        else if (!await db.SpeechModelOffers.AnyAsync(o => o.Ref == key))
        {
            throw new NotFoundException("That cloud speech model has not been added.");
        }
    }

    private async Task<ProviderRecord> SpeechProviderAsync(Guid providerId)
    {
        var provider = await providers.GetAsync(providerId, CancellationToken.None) ?? throw new NotFoundException("There is no such provider.");
        return CloudSpeechLabels.CanTranscribe(provider) ? provider : throw new BadRequestException($"{provider.Name} runs on a server of its own and has no speech models to add.");
    }

    private async Task<HashSet<string>> AddedAsync(Guid providerId)
    {
        var added = await db.SpeechModelOffers.AsNoTracking().Where(o => o.IsCloud && o.ProviderId == providerId && o.DeletedAt == null).Select(o => o.ModelId).ToListAsync();
        return [.. added];
    }

    // The label and price the provider gives this id. A typed id the provider doesn't list is added as it is, without a price;
    // so is one when the provider can't be asked, because the admin has already named the model.
    private async Task<(string Label, string? Price)> LookUpAsync(ProviderRecord provider, string id)
    {
        try
        {
            var found = (await lists.ListAsync(provider, CancellationToken.None)).FirstOrDefault(m => m.Id == id);
            return found is null ? (id, null) : (found.Label, found.PriceLabel);
        }
        catch (BadRequestException exception)
        {
            logger.LogWarning(exception, "Could not read the speech models of a provider while adding one");
            return (id, null);
        }
    }

    private static string DetailOf(ListedSpeechModel model)
    {
        var languages = CloudSpeechLabels.LanguagesLabel(model.Id);
        return model.Hosts.Count == 0 ? languages : $"{languages} · {string.Join(", ", model.Hosts)}";
    }

    // The change is saved by now, so a live message that can't be sent must not fail the request. Open pages read it on their next load.
    private async Task TellAdminsAsync()
    {
        try
        {
            await live.ToAdminsAsync(new TranscriptionChanged());
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Could not tell the open admin pages that the cloud speech models changed");
        }
    }
}
