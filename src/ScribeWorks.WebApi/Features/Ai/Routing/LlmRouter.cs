using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Routing;

// Sends each task to its own model, or to the Default's when it has none (D4), with its fallback. A Regenerate pick becomes the
// primary and has no fallback. When SCRIBEWORKS_LLM_* is set, its model is the locked Default (D14). Nothing is cached: an admin's
// change applies to the next call.
[RegisterSingleton(For = typeof(ILlmRouter))]
public sealed class LlmRouter(ILlmSettings settings, IProviderStore providers, IServiceScopeFactory scopes) : ILlmRouter
{
    public async Task<TaskRoute?> RouteAsync(LlmTask task, ModelRef? overrideModel, CancellationToken cancellationToken)
    {
        if (overrideModel != null)
        {
            return await ResolveAsync(overrideModel, cancellationToken) is { } picked ? new TaskRoute(task, picked, null) : null;
        }

        var rows = await ReadRowsAsync(task, cancellationToken);
        var own = task == LlmTask.Default ? null : rows.FirstOrDefault(r => r.Task == task);
        if (own?.ProviderId != null)
        {
            var primary = await FindAsync(own.ProviderId.Value, own.ModelId, true, cancellationToken);
            return primary == null ? null : new TaskRoute(task, primary, await FallbackAsync(own, cancellationToken));
        }

        var fromDefault = await DefaultAsync(rows.FirstOrDefault(r => r.Task == LlmTask.Default), cancellationToken);
        return fromDefault == null ? null : new TaskRoute(task, fromDefault.Value.Primary, fromDefault.Value.Fallback);
    }

    public Task<RoutedModel?> ResolveAsync(ModelRef model, CancellationToken cancellationToken)
        => FindAsync(model.ProviderId, model.ModelId, false, cancellationToken);

    private async Task<(RoutedModel Primary, RoutedModel? Fallback)?> DefaultAsync(LlmTaskSetting? row, CancellationToken cancellationToken)
    {
        var setup = (await settings.GetAsync(cancellationToken)).Endpoint;
        if (await providers.GetAsync(LlmProviders.ENVIRONMENT_ID, cancellationToken) != null)
        {
            return setup == null ? null : (Setup(setup, LlmProviders.ENVIRONMENT_ID, LlmProviders.ENVIRONMENT_NAME), null);
        }

        if (row?.ProviderId != null)
        {
            var primary = await FindAsync(row.ProviderId.Value, row.ModelId, true, cancellationToken);
            return primary == null ? null : (primary, await FallbackAsync(row, cancellationToken));
        }

#pragma warning disable S1135
        // TODO: drop this when the old endpoint form in Settings > Summaries is retired and the Default is always a task setting.
#pragma warning restore S1135
        return setup == null ? null : (Setup(setup, LlmProviders.FROM_SETUP_ID, LlmProviders.FROM_SETUP_NAME), null);
    }

    // A fallback that no longer resolves is dropped: the task runs without one.
    private async Task<RoutedModel?> FallbackAsync(LlmTaskSetting row, CancellationToken cancellationToken)
        => row.FallbackProviderId == null ? null : await FindAsync(row.FallbackProviderId.Value, row.FallbackModelId, false, cancellationToken);

    private static RoutedModel Setup(LlmEndpoint endpoint, Guid providerId, string name) => new(
        new ModelRef(providerId, endpoint.Model),
        endpoint with { ProviderId = providerId },
        ProviderKind.Custom,
        ModelWhere.Cloud,
        name,
        endpoint.Model,
        null);

    // includeGone keeps a task's own primary routable after the provider dropped it from its list: the call then fails at the
    // provider and the task runs its fallback (D18, D20) instead of silently switching model.
    private async Task<RoutedModel?> FindAsync(Guid providerId, string? modelId, bool includeGone, CancellationToken cancellationToken)
    {
        if (modelId == null || await providers.GetAsync(providerId, cancellationToken) is not { } provider)
        {
            return null;
        }

        if (provider.LockedByEnvironment)
        {
            var endpoint = (await settings.GetAsync(cancellationToken)).Endpoint;
            return endpoint?.Model == modelId ? Setup(endpoint, provider.Id, provider.Name) : null;
        }

        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.LlmModels.AsNoTracking().SingleOrDefaultAsync(
            m => m.ProviderId == providerId && m.ModelId == modelId && m.Enabled && (includeGone || m.GoneAt == null), cancellationToken);
        if (row == null)
        {
            return null;
        }

        var isOpenRouter = provider.Kind == ProviderKind.OpenRouter;
        // No settings row yet means the switch is still at its default, on (D9).
        var denyDataCollection = isOpenRouter
            && (await db.LlmSettings.AsNoTracking().Where(r => r.Id == LlmSettingsRow.SINGLE_ID).Select(r => (bool?)r.DenyDataCollection).SingleOrDefaultAsync(cancellationToken) ?? true);
        var endpointOf = new LlmEndpoint(
            ProviderUrls.OpenAiBase(provider.BaseUrl),
            provider.ApiKey,
            row.ModelId,
            row.ContextTokens > 0 ? row.ContextTokens : LlmSetup.DEFAULT_CONTEXT_TOKENS,
            LlmSetup.DEFAULT_REQUEST_TIMEOUT_SECONDS,
            provider.Id,
            isOpenRouter,
            denyDataCollection);
        var prices = row.PriceInPerMillion is { } input && row.PriceOutPerMillion is { } output ? new ModelPrices(input, output) : null;
        return new RoutedModel(new ModelRef(providerId, modelId), endpointOf, provider.Kind, provider.Where, provider.Name, row.Label, prices);
    }

    private async Task<List<LlmTaskSetting>> ReadRowsAsync(LlmTask task, CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.LlmTaskSettings.AsNoTracking().Where(s => s.Task == task || s.Task == LlmTask.Default).ToListAsync(cancellationToken);
    }
}
