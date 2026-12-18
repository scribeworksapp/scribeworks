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

namespace ScribeWorks.WebApi.Features.Ai.Settings;

[RegisterPerRequest(For = typeof(IAiSettingsService))]
public class AiSettingsService(IAiCaller caller, AppDbContext db, IProviderStore providers, ILlmRouter router, ILlmSettings settings) : IAiSettingsService
{
    private static readonly LlmTask[] TASKS = [LlmTask.Default, LlmTask.Summary, LlmTask.Cleanup];

    public Task<AiSettingsView> GetAsync() => BuildAsync(caller.IsAdminInBrowser);

    public async Task<AiSettingsView> SetTaskAsync(string task, TaskModelRequest request)
    {
        var parsed = TASKS.Cast<LlmTask?>().FirstOrDefault(t => AiSettingsText.TaskKey(t!.Value) == task.ToLowerInvariant()) ?? throw new NotFoundException("not_found");

        if (parsed == LlmTask.Default && request.Model == null)
        {
            throw new BadRequestException("default_required", "model");
        }

        if (parsed == LlmTask.Default && await providers.GetAsync(LlmProviders.ENVIRONMENT_ID, CancellationToken.None) != null)
        {
            throw new ConflictException("locked_by_environment");
        }

        var primary = await FindAsync(request.Model, "model");
        var fallback = await FindAsync(request.Fallback, "fallback");
        // A task with no model of its own runs the Default's, so the fallback is checked against that.
        var used = primary ?? (await router.RouteAsync(LlmTask.Default, null, CancellationToken.None))?.Primary;
        if (used?.Where == ModelWhere.Local && fallback?.Where == ModelWhere.Cloud)
        {
            throw new BadRequestException("fallback_leaves_network", "fallback");
        }

        var row = await db.LlmTaskSettings.SingleOrDefaultAsync(s => s.Task == parsed);
        if (row == null)
        {
            row = new LlmTaskSetting { Task = parsed };
            db.LlmTaskSettings.Add(row);
        }

        row.ProviderId = request.Model?.ProviderId;
        row.ModelId = request.Model?.ModelId;
        row.FallbackProviderId = primary == null || fallback == null ? null : request.Fallback!.ProviderId;
        row.FallbackModelId = primary == null || fallback == null ? null : request.Fallback!.ModelId;
        await db.SaveChangesAsync();
        return await BuildAsync(true);
    }

    public async Task<AiSettingsView> SetPrivacyAsync(PrivacyRequest request)
    {
        var row = await db.LlmSettings.SingleOrDefaultAsync(r => r.Id == LlmSettingsRow.SINGLE_ID);
        if (row == null)
        {
            row = new LlmSettingsRow();
            db.LlmSettings.Add(row);
        }

        row.DenyDataCollection = request.DenyDataCollection;
        await db.SaveChangesAsync();
        return await BuildAsync(true);
    }

    private async Task<AiSettingsView> BuildAsync(bool isAdmin)
    {
        var rows = await db.LlmTaskSettings.AsNoTracking().ToListAsync();
        var environment = await providers.GetAsync(LlmProviders.ENVIRONMENT_ID, CancellationToken.None) != null;
        var routes = new List<TaskRoute?>();
        foreach (var task in TASKS)
        {
            routes.Add(await router.RouteAsync(task, null, CancellationToken.None));
        }

        var deny = await db.LlmSettings.AsNoTracking().Where(r => r.Id == LlmSettingsRow.SINGLE_ID).Select(r => (bool?)r.DenyDataCollection).SingleOrDefaultAsync() ?? true;
        var tasks = TASKS.Select((task, i) => TaskView(task, routes[i], rows.Any(r => r.Task == task && r.ProviderId != null), environment, isAdmin)).ToList();
        var notSetUp = routes.All(r => r == null);
        return new AiSettingsView(
            isAdmin,
            notSetUp,
            notSetUp ? AiSettingsText.NOT_SET_UP_NOTE : null,
            environment,
            AiSettingsText.Privacy(routes, deny, await OffersCloudSpeechAsync()),
            deny,
            AiSettingsText.DENY_NOTE,
            isAdmin ? await ProviderViewsAsync() : [],
            tasks);
    }

    // An offer whose provider was removed can't be used, so it doesn't count.
    private async Task<bool> OffersCloudSpeechAsync()
    {
        if (!await db.ServerSettings.AnyAsync(s => s.ServerTranscriptionEnabled && s.CloudSpeechAllowed))
        {
            return false;
        }

        var offers = await SpeechOffers.CountsAsync(db);
        return offers.Count > 0 && (await providers.ListAsync(CancellationToken.None)).Any(p => offers.ContainsKey(p.Id));
    }

    private static TaskModelView TaskView(LlmTask task, TaskRoute? route, bool hasOwnModel, bool environment, bool isAdmin)
    {
        var key = AiSettingsText.TaskKey(task);
        var usesDefault = task != LlmTask.Default && !hasOwnModel;
        var primary = route?.Primary;
        var fallback = route?.Fallback;
        return new TaskModelView(
            key,
            AiSettingsText.TaskLabel(task),
            usesDefault,
            primary == null ? null : new ModelRefView(primary.Ref.ProviderId, primary.Ref.ModelId),
            primary?.ModelLabel,
            primary?.ProviderName,
            primary == null ? null : primary.Where.ToString().ToLowerInvariant(),
            fallback == null ? null : new ModelRefView(fallback.Ref.ProviderId, fallback.Ref.ModelId),
            fallback?.ModelLabel,
            fallback?.ProviderName,
            fallback == null ? null : fallback.Where.ToString().ToLowerInvariant(),
            primary == null ? "No model" : PerHourEstimate.Label(key, primary.Prices?.InputPerMillion, primary.Prices?.OutputPerMillion, primary.Where == ModelWhere.Local),
            usesDefault && isAdmin ? "Uses the default." : null,
            task == LlmTask.Default && environment);
    }

    private async Task<IReadOnlyList<ProviderView>> ProviderViewsAsync()
    {
        var models = await db.LlmModels.AsNoTracking().ToListAsync();
        var speech = await SpeechOffers.CountsAsync(db);
        var views = new List<ProviderView>();
        foreach (var provider in await providers.ListAsync(CancellationToken.None))
        {
            if (provider.LockedByEnvironment)
            {
                // The environment's one model is not in the table, so it is made here.
                var endpoint = (await settings.GetAsync(CancellationToken.None)).Endpoint;
                LlmModel[] own = endpoint == null ? [] : [new LlmModel { ProviderId = provider.Id, ModelId = endpoint.Model, Label = endpoint.Model, ContextTokens = endpoint.ContextTokens }];
                views.Add(ProviderViews.From(provider, own, speech.GetValueOrDefault(provider.Id)));
                continue;
            }

            views.Add(ProviderViews.From(provider, models.Where(m => m.ProviderId == provider.Id).ToList(), speech.GetValueOrDefault(provider.Id)));
        }

        return views;
    }

    // Where the model runs, or null when no model was given. unknown_model for a model no live provider offers.
    private async Task<RoutedModel?> FindAsync(ModelRefView? model, string field)
    {
        if (model == null)
        {
            return null;
        }

        return await router.ResolveAsync(new ModelRef(model.ProviderId, model.ModelId), CancellationToken.None)
            ?? throw new BadRequestException("unknown_model", field);
    }
}
