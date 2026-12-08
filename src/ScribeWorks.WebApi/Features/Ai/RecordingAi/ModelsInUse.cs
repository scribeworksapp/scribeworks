using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.RecordingAi;

[RegisterPerRequest(For = typeof(IModelsInUse))]
public class ModelsInUse(AppDbContext db, ILlmRouter router) : IModelsInUse
{
    private static readonly LlmTask[] TASK_ORDER = [LlmTask.Summary, LlmTask.Cleanup, LlmTask.Default];

    public async Task<IReadOnlyList<ModelInUse>> ListAsync(CancellationToken cancellationToken)
    {
        var settings = await db.LlmTaskSettings.AsNoTracking().ToListAsync(cancellationToken);
        var seen = new HashSet<ModelRef>();
        var found = new List<ModelInUse>();
        foreach (var task in TASK_ORDER)
        {
            var setting = settings.SingleOrDefault(s => s.Task == task);
            if (setting == null)
            {
                continue;
            }

            await AddAsync(found, seen, Of(setting.ProviderId, setting.ModelId), $"The {Name(task)} model", cancellationToken);
            await AddAsync(found, seen, Of(setting.FallbackProviderId, setting.FallbackModelId), $"The {Name(task)} fallback", cancellationToken);
        }

        return [.. found.Where(m => m.Model.Where == ModelWhere.Local), .. found.Where(m => m.Model.Where != ModelWhere.Local)];
    }

    private async Task AddAsync(List<ModelInUse> found, HashSet<ModelRef> seen, ModelRef? model, string role, CancellationToken cancellationToken)
    {
        if (model == null || !seen.Add(model))
        {
            return;
        }

        if (await router.ResolveAsync(model, cancellationToken) is { } routed)
        {
            found.Add(new ModelInUse(routed, role));
        }
    }

    private static ModelRef? Of(Guid? providerId, string? modelId) => providerId is { } provider && modelId != null ? new ModelRef(provider, modelId) : null;

    private static string Name(LlmTask task) => task switch
    {
        LlmTask.Cleanup => "Clean-up",
        LlmTask.Summary => "Summary",
        _ => "default",
    };
}
