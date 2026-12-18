using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Labels;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// The models an admin may pick from (L4): the enabled, not-gone models of live providers, local first. While "only use hosts
// that don't keep the text" is on, OpenRouter models without a Zero Data Retention host are hidden and counted (D19). A refresh
// reads the provider's list again, marks models that vanished as gone (S12) and reports the provider's status.
[RegisterPerRequest(For = typeof(IModelCatalog))]
public sealed class ModelCatalog(AppDbContext db, IProviderStore providers, IProviderHealth health, ProviderModelFetcher fetcher, TimeProvider clock) : IModelCatalog
{
    private static readonly int[] MIN_CONTEXTS = [8000, 32000, 128000];

    private const string HIDDEN_REASON = "Their hosts keep the text. Turn off \"only use hosts that don't keep the text\" to see them.";

    public async Task<PickerView> ListAsync(PickerQuery query)
    {
        var task = TaskOf(query.Task);
        var denyDataCollection = await db.LlmSettings.AsNoTracking().Where(r => r.Id == LlmSettingsRow.SINGLE_ID)
            .Select(r => (bool?)r.DenyDataCollection).SingleOrDefaultAsync() ?? true;

        var rows = await (
            from m in db.LlmModels.AsNoTracking()
            join p in db.LlmProviders.AsNoTracking() on m.ProviderId equals p.Id
            where p.DeletedAt == null && m.Enabled && m.GoneAt == null && m.CanChat
            select new Candidate(m, p)).ToListAsync();

        var hidden = denyDataCollection ? rows.Count(r => r.Provider.Kind == ProviderKind.OpenRouter && !r.Model.HasZdrHost) : 0;
        var visible = rows.Where(r => !denyDataCollection || r.Provider.Kind != ProviderKind.OpenRouter || r.Model.HasZdrHost).ToList();
        var shown = Sorted(visible.Where(r => Matches(r, query)), query.Sort, task).ToList();

        var groups = shown
            .GroupBy(r => r.Provider.Id)
            .OrderBy(g => g.First().Provider.Where == ModelWhere.Local ? 0 : 1)
            .ThenBy(g => g.First().Provider.Name, StringComparer.Ordinal)
            .ThenBy(g => g.Key)
            .Select(g => new PickerGroupView(GroupTitle(g.First().Provider, denyDataCollection), [.. g.Select(r => Row(r, task))]))
            .ToList();

        return new PickerView(
            $"Model for {TitleOf(task)}",
            await CurrentLabelAsync(task),
            new PickerCountsView(visible.Count, visible.Count(r => r.Provider.Where == ModelWhere.Local), visible.Count(r => r.Provider.Where == ModelWhere.Cloud)),
            groups,
            $"Showing {shown.Count} of {visible.Count}" + (hidden > 0 ? $" · {hidden} hidden because their hosts keep the text" : ""),
            hidden,
            hidden > 0 ? HIDDEN_REASON : null);
    }

    public async Task RefreshAsync(Guid providerId, CancellationToken cancellationToken)
    {
        var provider = await providers.GetAsync(providerId, cancellationToken) ?? throw new NotFoundException("not_found");
        if (provider.LockedByEnvironment)
        {
            return;
        }

        var stored = await db.LlmModels.Where(m => m.ProviderId == providerId).ToListAsync(cancellationToken);
        FetchedCatalog fetched;
        try
        {
            fetched = await fetcher.FetchAsync(provider, cancellationToken);
        }
        catch (CatalogFetchException e)
        {
            await health.ReportAsync(providerId, e.Status, cancellationToken);
            return;
        }

        Apply(stored, fetched, providerId, clock.GetUtcNow());
        if (fetched.ServerLabel != null)
        {
            var row = await db.LlmProviders.SingleOrDefaultAsync(p => p.Id == providerId, cancellationToken);
            row?.ServerLabel = fetched.ServerLabel;
        }
        await db.SaveChangesAsync(cancellationToken);
        await health.ReportAsync(providerId, ProviderStatus.Working, cancellationToken);
    }

    private void Apply(List<LlmModel> stored, FetchedCatalog fetched, Guid providerId, DateTimeOffset now)
    {
        var byId = stored.ToDictionary(m => m.ModelId, StringComparer.Ordinal);
        foreach (var listed in fetched.Models.DistinctBy(m => m.Id, StringComparer.Ordinal))
        {
            var hasZdrHost = fetched.ZdrModelIds?.Contains(listed.Id);
            if (!byId.TryGetValue(listed.Id, out var model))
            {
                model = new LlmModel { ProviderId = providerId, ModelId = listed.Id, Label = listed.Label };
                db.LlmModels.Add(model);
            }
            model.Label = listed.Label;
            model.ContextTokens = listed.ContextTokens ?? (model.ContextTokens > 0 ? model.ContextTokens : LlmSetup.DEFAULT_CONTEXT_TOKENS);
            model.PriceInPerMillion = listed.PriceInPerMillion;
            model.PriceOutPerMillion = listed.PriceOutPerMillion;
            model.CanChat = listed.CanChat;
            model.HasZdrHost = hasZdrHost ?? model.HasZdrHost;
            model.LastSeenAt = now;
            model.GoneAt = null;
        }

        var listedIds = fetched.Models.Select(m => m.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var model in stored.Where(m => m.GoneAt == null && !listedIds.Contains(m.ModelId)))
        {
            model.GoneAt = now;
        }
    }

    private const string LOCAL_TITLE = "On your servers";

    private const string OPENROUTER_TITLE = "OpenRouter · only hosts that don't keep the text";

    private static string GroupTitle(LlmProvider provider, bool denyDataCollection)
    {
        if (provider.Where == ModelWhere.Local)
        {
            return LOCAL_TITLE;
        }
        return provider.Kind == ProviderKind.OpenRouter && denyDataCollection ? OPENROUTER_TITLE : provider.Name;
    }

    private async Task<string> CurrentLabelAsync(LlmTask task)
    {
        var settings = await db.LlmTaskSettings.AsNoTracking().ToListAsync();
        var own = settings.SingleOrDefault(s => s.Task == task);
        if (own?.ProviderId != null && await LabelOfAsync(own.ProviderId.Value, own.ModelId) is { } label)
        {
            return $"Now: {label}";
        }

        if (task == LlmTask.Transcription)
        {
            return "Now: no model chosen";
        }

        var fallbackTo = settings.SingleOrDefault(s => s.Task == LlmTask.Default);
        var defaultLabel = fallbackTo?.ProviderId != null ? await LabelOfAsync(fallbackTo.ProviderId.Value, fallbackTo.ModelId) : null;
        if (defaultLabel == null)
        {
            return "Now: no model chosen";
        }
        return task == LlmTask.Default ? $"Now: {defaultLabel}" : $"Now: uses the default ({defaultLabel})";
    }

    private Task<string?> LabelOfAsync(Guid providerId, string? modelId)
        => db.LlmModels.AsNoTracking().Where(m => m.ProviderId == providerId && m.ModelId == modelId).Select(m => m.Label).SingleOrDefaultAsync();

    private static PickerRowView Row(Candidate candidate, LlmTask task)
    {
        var (model, provider) = (candidate.Model, candidate.Provider);
        var isLocal = provider.Where == ModelWhere.Local;
        var (input, output) = PerHourEstimate.Tokens(task.ToString().ToLowerInvariant());
        return new PickerRowView(
            new ModelRefView(model.ProviderId, model.ModelId),
            model.Label,
            model.ModelId,
            provider.Name,
            isLocal ? "local" : "cloud",
            TokenLabels.Context(model.ContextTokens),
            model.ContextTokens < input + output,
            MoneyLabels.PerMillion(model.PriceInPerMillion, isLocal),
            MoneyLabels.PerMillion(model.PriceOutPerMillion, isLocal),
            PerHourEstimate.Label(task.ToString().ToLowerInvariant(), model.PriceInPerMillion, model.PriceOutPerMillion, isLocal));
    }

    // Unknown filter and sort values are ignored, not errors.
    private static bool Matches(Candidate candidate, PickerQuery query)
    {
        var (model, provider) = (candidate.Model, candidate.Provider);
        if (query.Where is "local" or "cloud" && (provider.Where == ModelWhere.Local) != (query.Where == "local"))
        {
            return false;
        }
        if (query.MinContext is { } min && MIN_CONTEXTS.Contains(min) && model.ContextTokens < min)
        {
            return false;
        }
        if (query.Provider is { } providerId && provider.Id != providerId)
        {
            return false;
        }
        var q = query.Q?.Trim();
        return string.IsNullOrEmpty(q)
            || model.Label.Contains(q, StringComparison.OrdinalIgnoreCase)
            || model.ModelId.Contains(q, StringComparison.OrdinalIgnoreCase);
    }

    private static IEnumerable<Candidate> Sorted(IEnumerable<Candidate> rows, string? sort, LlmTask task)
    {
        var ordered = sort switch
        {
            "cheapest" => rows.OrderBy(r => Cost(r, task) ?? decimal.MaxValue),
            "context" => rows.OrderByDescending(r => r.Model.ContextTokens),
            _ => rows.OrderBy(_ => 0),
        };
        return ordered.ThenBy(r => r.Model.Label, StringComparer.OrdinalIgnoreCase).ThenBy(r => r.Model.ModelId, StringComparer.Ordinal);
    }

    private static decimal? Cost(Candidate candidate, LlmTask task)
        => candidate.Provider.Where == ModelWhere.Local
            ? 0m
            : PerHourEstimate.Usd(task.ToString().ToLowerInvariant(), candidate.Model.PriceInPerMillion, candidate.Model.PriceOutPerMillion);

    private static LlmTask TaskOf(string? task) => task?.ToLowerInvariant() switch
    {
        "summary" => LlmTask.Summary,
        "cleanup" => LlmTask.Cleanup,
        "transcription" => LlmTask.Transcription,
        _ => LlmTask.Default,
    };

    private static string TitleOf(LlmTask task) => task switch
    {
        LlmTask.Summary => "Summary",
        LlmTask.Cleanup => "Clean-up",
        LlmTask.Transcription => "Transcription",
        _ => "everything else",
    };

    private sealed record Candidate(LlmModel Model, LlmProvider Provider);
}
