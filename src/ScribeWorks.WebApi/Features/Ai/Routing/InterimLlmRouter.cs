using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Ai.Routing;

#pragma warning disable S1135
// TODO: replaced by a router that reads each task's model and fallback from the task settings.
#pragma warning restore S1135
// Sends every task to the one endpoint the settings resolve, with no fallback. A Regenerate pick is honoured: it is looked up in
// the providers and their models.
[RegisterSingleton(For = typeof(ILlmRouter))]
public sealed class InterimLlmRouter(ILlmSettings settings, IProviderStore providers, IServiceScopeFactory scopes) : ILlmRouter
{
    public async Task<TaskRoute?> RouteAsync(LlmTask task, ModelRef? overrideModel, CancellationToken cancellationToken)
    {
        if (overrideModel != null)
        {
            return await ResolveAsync(overrideModel, cancellationToken) is { } picked ? new TaskRoute(task, picked, null) : null;
        }

        var endpoint = (await settings.GetAsync(cancellationToken)).Endpoint;
        if (endpoint == null)
        {
            return null;
        }

        var primary = new RoutedModel(
            new ModelRef(LlmProviders.FROM_SETUP_ID, endpoint.Model),
            endpoint with { ProviderId = LlmProviders.FROM_SETUP_ID },
            ProviderKind.Custom,
            ModelWhere.Cloud,
            LlmProviders.FROM_SETUP_NAME,
            endpoint.Model,
            null);
        return new TaskRoute(task, primary, null);
    }

    public async Task<RoutedModel?> ResolveAsync(ModelRef model, CancellationToken cancellationToken)
    {
        var provider = await providers.GetAsync(model.ProviderId, cancellationToken);
        if (provider == null)
        {
            return null;
        }

        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.LlmModels.AsNoTracking().SingleOrDefaultAsync(
            m => m.ProviderId == model.ProviderId && m.ModelId == model.ModelId && m.Enabled && m.GoneAt == null, cancellationToken);
        if (row == null)
        {
            return null;
        }

        var denyDataCollection = provider.Kind == ProviderKind.OpenRouter
            && await db.LlmSettings.AsNoTracking().Where(r => r.Id == Summaries.Data.LlmSettingsRow.SINGLE_ID).Select(r => r.DenyDataCollection).SingleOrDefaultAsync(cancellationToken);
        var endpoint = new LlmEndpoint(
            provider.BaseUrl,
            provider.ApiKey,
            row.ModelId,
            row.ContextTokens > 0 ? row.ContextTokens : LlmSetup.DEFAULT_CONTEXT_TOKENS,
            LlmSetup.DEFAULT_REQUEST_TIMEOUT_SECONDS,
            provider.Id,
            provider.Kind == ProviderKind.OpenRouter,
            denyDataCollection);
        var prices = row.PriceInPerMillion is { } input && row.PriceOutPerMillion is { } output ? new ModelPrices(input, output) : null;
        return new RoutedModel(model, endpoint, provider.Kind, provider.Where, provider.Name, row.Label, prices);
    }
}
