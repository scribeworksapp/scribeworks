using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Catalog;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Providers;

// An admin's changes to providers (L3). The key is sealed the way SCR-3's was and only its last four characters are kept in the
// open. A removed provider is soft-deleted. An OpenRouter provider's key is checked before it is saved, and its model list is
// refreshed after.
[RegisterPerRequest(For = typeof(IProviderAdmin))]
public sealed class ProviderAdmin(
    AppDbContext db,
    IProviderStore store,
    IProviderDiscovery discovery,
    IOpenRouterKeyCheck keyCheck,
    IModelCatalog catalog,
    IProviderHealth health,
    IDataProtectionProvider protection,
    TimeProvider clock) : IProviderAdmin
{
    private readonly IDataProtector _protector = protection.CreateProtector(LlmSettings.KEY_PURPOSE);

    // What a checked OpenRouter key says about the provider, reported through IProviderHealth once the row is saved.
    private ProviderStatus? _keyStatus;

    public async Task<ProviderView> AddAsync(AddProviderRequest request)
    {
        var kind = KindOf(request.Kind);
        var baseUrl = BaseUrlOf(kind, request.BaseUrl);
        Require(kind, request.Models);
        var now = clock.GetUtcNow();
        var provider = new LlmProvider
        {
            Id = Guid.NewGuid(),
            Name = NameOf(request.Name),
            Kind = kind,
            Where = WhereOf(kind, request.Where, ModelWhere.Cloud),
            BaseUrl = baseUrl,
            Status = ProviderStatus.NotInUse,
            StatusSince = now,
        };
        await SealKeyAsync(provider, request.ApiKey);
        db.LlmProviders.Add(provider);
        SyncModels(provider.Id, request.Models, []);
        await db.SaveChangesAsync();
        await AfterSaveAsync(provider);
        return await ViewAsync(provider.Id);
    }

    public async Task<ProviderView> UpdateAsync(Guid id, UpdateProviderRequest request)
    {
        _ = await ChangeableAsync(id);
        var provider = await db.LlmProviders.SingleAsync(p => p.Id == id);
        var baseUrl = BaseUrlOf(provider.Kind, request.BaseUrl);
        Require(provider.Kind, request.Models);
        provider.Name = NameOf(request.Name);
        provider.BaseUrl = baseUrl;
        provider.Where = WhereOf(provider.Kind, request.Where, provider.Where);
        await SealKeyAsync(provider, request.ApiKey);
        if (provider.Kind != ProviderKind.OpenRouter)
        {
            // OpenRouter's models come from the catalogue refresh, so an edit sends none and must not switch them off.
            var existing = await db.LlmModels.Where(m => m.ProviderId == id).ToListAsync();
            SyncModels(id, request.Models, existing);
        }
        await db.SaveChangesAsync();
        await AfterSaveAsync(provider);
        return await ViewAsync(id);
    }

    public async Task DeleteAsync(Guid id)
    {
        _ = await ChangeableAsync(id);
        if (await db.LlmTaskSettings.AnyAsync(s => s.ProviderId == id || s.FallbackProviderId == id))
        {
            throw new ConflictException("provider_in_use");
        }
        var provider = await db.LlmProviders.SingleAsync(p => p.Id == id);
        provider.DeletedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
    }

    public Task<DiscoveryView> DiscoverAsync(DiscoverRequest request) => discovery.DiscoverAsync(request, CancellationToken.None);

    public Task<KeyCheckView> CheckKeyAsync(KeyCheckRequest request) => keyCheck.CheckAsync(request, CancellationToken.None);

    // 404 for an unknown or removed provider, 409 for the one the environment sets.
    private async Task<ProviderRecord> ChangeableAsync(Guid id)
    {
        var provider = await store.GetAsync(id, CancellationToken.None) ?? throw new NotFoundException("not_found");
        return provider.LockedByEnvironment ? throw new ConflictException("locked_by_environment") : provider;
    }

    private static ProviderKind KindOf(string kind) => kind switch
    {
        "openrouter" => ProviderKind.OpenRouter,
        "local" => ProviderKind.Local,
        "custom" => ProviderKind.Custom,
        _ => throw new BadRequestException("invalid_kind", "kind"),
    };

    // OpenRouter has one address. The others take what the admin typed.
    private static string BaseUrlOf(ProviderKind kind, string typed)
        => kind == ProviderKind.OpenRouter ? ProviderUrls.OPENROUTER_BASE : ProviderUrls.Clean(typed) ?? throw new BadRequestException("invalid_url", "baseUrl");

    private static string NameOf(string name) => string.IsNullOrWhiteSpace(name) ? throw new BadRequestException("name_required", "name") : name.Trim();

    // OpenRouter has no list to tick: its whole catalogue comes from the refresh after the save.
    private static void Require(ProviderKind kind, IReadOnlyList<ProviderModelInput> models)
    {
        if (kind != ProviderKind.OpenRouter && models.Count == 0)
        {
            throw new BadRequestException("no_models_ticked", "models");
        }
    }

    // Only a Custom provider's place is the admin's to say (D15): OpenRouter is cloud and a Local server is local.
    private static ModelWhere WhereOf(ProviderKind kind, string requested, ModelWhere current) => kind switch
    {
        ProviderKind.OpenRouter => ModelWhere.Cloud,
        ProviderKind.Local => ModelWhere.Local,
        _ => requested switch
        {
            "local" => ModelWhere.Local,
            "cloud" => ModelWhere.Cloud,
            _ => current,
        },
    };

    // A typed key replaces the stored one; none keeps it. An OpenRouter key must work before it is saved.
    private async Task SealKeyAsync(LlmProvider provider, string? typed)
    {
        var key = string.IsNullOrWhiteSpace(typed) ? null : typed.Trim();
        if (key == null)
        {
            if (provider.Kind == ProviderKind.OpenRouter && string.IsNullOrEmpty(provider.ProtectedApiKey))
            {
                throw new BadRequestException("key_refused", "apiKey");
            }
            return;
        }
        if (provider.Kind == ProviderKind.OpenRouter)
        {
            var checkedKey = await keyCheck.TryAsync(key, CancellationToken.None) ?? throw new BadRequestException("key_refused", "apiKey");
            provider.CreditLabel = checkedKey.CreditLabel;
            provider.LimitLabel = checkedKey.LimitLabel;
            _keyStatus = checkedKey.Works ? ProviderStatus.Working : ProviderStatus.NoCredit;
        }
        provider.ProtectedApiKey = _protector.Protect(key);
        provider.KeyLast4 = key.Length >= 4 ? key[^4..] : key;
    }

    // Ticked models are added or switched on and the rest are switched off: nothing is deleted, so a task keeps its model's row.
    private void SyncModels(Guid providerId, IReadOnlyList<ProviderModelInput> ticked, IReadOnlyList<LlmModel> existing)
    {
        var now = clock.GetUtcNow();
        var byId = existing.ToDictionary(m => m.ModelId, StringComparer.Ordinal);
        foreach (var model in existing)
        {
            model.Enabled = ticked.Any(t => t.ModelId == model.ModelId);
        }
        foreach (var input in ticked.DistinctBy(t => t.ModelId, StringComparer.Ordinal))
        {
            if (byId.TryGetValue(input.ModelId, out var model))
            {
                model.ContextTokens = input.ContextTokens ?? model.ContextTokens;
                model.PriceInPerMillion = input.PriceInPerMillion;
                model.PriceOutPerMillion = input.PriceOutPerMillion;
                model.GoneAt = null;
                model.LastSeenAt = now;
                continue;
            }
            db.LlmModels.Add(new LlmModel
            {
                ProviderId = providerId,
                ModelId = input.ModelId,
                Label = input.ModelId,
                ContextTokens = input.ContextTokens ?? 0,
                PriceInPerMillion = input.PriceInPerMillion,
                PriceOutPerMillion = input.PriceOutPerMillion,
                LastSeenAt = now,
            });
        }
    }

    private async Task AfterSaveAsync(LlmProvider provider)
    {
        if (_keyStatus is { } status)
        {
            await health.ReportAsync(provider.Id, status, CancellationToken.None);
        }
        if (provider.Kind == ProviderKind.OpenRouter)
        {
            await catalog.RefreshAsync(provider.Id, CancellationToken.None);
        }
    }

    private async Task<ProviderView> ViewAsync(Guid id)
    {
        var record = await store.GetAsync(id, CancellationToken.None) ?? throw new NotFoundException("not_found");
        var offered = (await SpeechOffers.CountsAsync(db)).GetValueOrDefault(id);
        return ProviderViews.From(record, await db.LlmModels.AsNoTracking().Where(m => m.ProviderId == id).ToListAsync(), offered);
    }
}
