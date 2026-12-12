using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Ai.Settings;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Setup;

// Order matters so a failure leaves nothing behind: refuse when a provider exists, add the provider (which checks the key and
// refreshes the OpenRouter catalogue), pick the models, and only then save the privacy switch and the three tasks. A provider
// with no usable model is removed again, which works because no task row points at it yet.
[RegisterPerRequest(For = typeof(IQuickSetup))]
public sealed class QuickSetup(
    AppDbContext db,
    IProviderStore providers,
    IProviderAdmin admin,
    IProviderDiscovery discovery,
    IAiSettingsService settings) : IQuickSetup
{
    public const string KIND_OPENROUTER = "openrouter";

    public const string KIND_LOCAL = "local";

    private const string OPENROUTER_NAME = "OpenRouter";

    private const string LOCAL_NAME = "Model server";

    public async Task<QuickSetupView> RunAsync(QuickSetupRequest request, CancellationToken cancellationToken)
    {
        if ((await providers.ListAsync(cancellationToken)).Count > 0)
        {
            throw new ConflictException("already_set_up");
        }

        var (provider, cleanup, summary) = request.Kind == KIND_LOCAL
            ? await AddLocalAsync(request.BaseUrl!, cancellationToken)
            : await AddOpenRouterAsync(request, cancellationToken);

        await settings.SetPrivacyAsync(new PrivacyRequest(request.DenyDataCollection));
        var cleanupRef = new ModelRefView(cleanup.ProviderId, cleanup.ModelId);
        await settings.SetTaskAsync("default", new TaskModelRequest(cleanupRef, null));
        await settings.SetTaskAsync("cleanup", new TaskModelRequest(cleanupRef, null));
        await settings.SetTaskAsync("summary", new TaskModelRequest(new ModelRefView(summary.ProviderId, summary.ModelId), null));
        return new QuickSetupView(provider, cleanup, summary);
    }

    private async Task<(QuickSetupProviderView, QuickSetupPickView, QuickSetupPickView)> AddOpenRouterAsync(QuickSetupRequest request, CancellationToken cancellationToken)
    {
        var added = await admin.AddAsync(new AddProviderRequest(KIND_OPENROUTER, OPENROUTER_NAME, string.Empty, request.ApiKey, "cloud", []));
        var candidates = await db.LlmModels.AsNoTracking()
            .Where(m => m.ProviderId == added.Id && m.Enabled && m.GoneAt == null && m.CanChat && (!request.DenyDataCollection || m.HasZdrHost))
            .ToListAsync(cancellationToken);
        var cleanup = Pick(candidates, LlmTask.Cleanup);
        var summary = Pick(candidates, LlmTask.Summary);
        if (cleanup == null || summary == null)
        {
            await admin.DeleteAsync(added.Id);
            throw new BadRequestException("no_models");
        }

        return (new QuickSetupProviderView(added.Id, added.Name), PickView(cleanup), PickView(summary));
    }

    // The first recommended model that is listed, else the cheapest one with room for a long transcript.
    private static LlmModel? Pick(IReadOnlyList<LlmModel> candidates, LlmTask task)
    {
        foreach (var id in RecommendedModels.For(task))
        {
            if (candidates.FirstOrDefault(m => m.ModelId == id) is { } recommended)
            {
                return recommended;
            }
        }

        return candidates
            .Where(m => m.ContextTokens >= RecommendedModels.MIN_CONTEXT_TOKENS)
            .OrderBy(m => (m.PriceInPerMillion ?? decimal.MaxValue / 4) + (m.PriceOutPerMillion ?? decimal.MaxValue / 4))
            .ThenBy(m => m.ModelId, StringComparer.Ordinal)
            .FirstOrDefault();
    }

    private async Task<(QuickSetupProviderView, QuickSetupPickView, QuickSetupPickView)> AddLocalAsync(string baseUrl, CancellationToken cancellationToken)
    {
        var found = await DiscoverAsync(baseUrl, cancellationToken);
        var chat = found.Models.Where(m => m.CanChat).ToList();
        if (chat.Count == 0)
        {
            throw new BadRequestException("no_models");
        }

        var added = await admin.AddAsync(new AddProviderRequest(
            KIND_LOCAL,
            LOCAL_NAME,
            baseUrl,
            null,
            "local",
            [.. chat.Select(m => new ProviderModelInput(m.ModelId, m.ContextTokens > 0 ? m.ContextTokens : null, null, null))]));
        var first = PickView(added.Id, chat[0].ModelId, chat[0].ModelId);
        return (new QuickSetupProviderView(added.Id, added.Name), first, first);
    }

    // A server that answers but lists no models has no models for us: that is no_models, not a bad address.
    private async Task<DiscoveryView> DiscoverAsync(string baseUrl, CancellationToken cancellationToken)
    {
        try
        {
            return await discovery.DiscoverAsync(new DiscoverRequest(KIND_LOCAL, baseUrl), cancellationToken);
        }
        catch (BadRequestException e) when (e.Message == "no_model_list")
        {
            throw new BadRequestException("no_models");
        }
    }

    private static QuickSetupPickView PickView(LlmModel model) => PickView(model.ProviderId, model.ModelId, model.Label);

    private static QuickSetupPickView PickView(Guid providerId, string modelId, string label) => new(providerId, modelId, label);
}
