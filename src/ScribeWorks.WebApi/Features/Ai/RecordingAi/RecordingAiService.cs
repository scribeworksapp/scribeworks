using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Labels;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Ai.Settings;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Ai.RecordingAi;

// A recording's AI card (L5): per task, the calls of the run that made what the recording shows now, found by RunId on the summary
// version or the clean transcript; then the totals and the Regenerate options. Only the owner reads it.
[RegisterPerRequest(For = typeof(IRecordingAi))]
public class RecordingAiService(AppDbContext db, ICurrentUser currentUser, IAiCaller caller, IModelsInUse inUse, IProviderStore providers) : IRecordingAi
{
    private const string NOTHING = "—";
    private const string UNKNOWN = "unknown";

    public async Task<RecordingAiView> GetAsync(Guid recordingId)
    {
        var userId = currentUser.Id;
        if (!await db.Recordings.AnyAsync(r => r.Id == recordingId && r.UserId == userId && r.DeletedAt == null))
        {
            throw new NotFoundException("not_found");
        }

        var summary = await db.Summaries.AsNoTracking().SingleOrDefaultAsync(s => s.RecordingId == recordingId);
        var version = await db.SummaryVersions.AsNoTracking()
            .Where(v => v.RecordingId == recordingId && v.RunId != null)
            .OrderByDescending(v => v.Number)
            .FirstOrDefaultAsync();
        var clean = await db.CleanTranscripts.AsNoTracking().SingleOrDefaultAsync(c => c.RecordingId == recordingId);

        var runIds = new[] { version?.RunId, clean?.RunId }.OfType<Guid>().ToList();
        var calls = await db.LlmCalls.AsNoTracking().Where(c => runIds.Contains(c.RunId)).OrderBy(c => c.At).ToListAsync();
        var options = await inUse.ListAsync(CancellationToken.None);

        var tasks = new List<RecordingAiTaskView>();
        if (await SummaryRowAsync(summary, version, calls, options) is { } summaryRow)
        {
            tasks.Add(summaryRow);
        }

        if (await CleanupRowAsync(clean, calls, options) is { } cleanupRow)
        {
            tasks.Add(cleanupRow);
        }

        return new RecordingAiView(tasks, TotalLabel(calls), Footnote(calls), Regenerate(options));
    }

    private async Task<RecordingAiTaskView?> SummaryRowAsync(Summary? summary, SummaryVersion? version, List<LlmCall> calls, IReadOnlyList<ModelInUse> options)
    {
        var made = version?.RunId is { } run ? calls.Where(c => c.RunId == run && c.Task == LlmTask.Summary).ToList() : [];
        if (summary is { State: SummaryState.Waiting, WaitingForProviderId: { } waitingFor })
        {
            return await WaitingRowAsync(LlmTask.Summary, waitingFor, made);
        }

        return await RowAsync(LlmTask.Summary, made, version is { Parts: > 1 } ? version.Parts : 0, options, includeSplitAdvice: true);
    }

    private async Task<RecordingAiTaskView?> CleanupRowAsync(CleanTranscript? clean, List<LlmCall> calls, IReadOnlyList<ModelInUse> options)
    {
        var made = clean?.RunId is { } run ? calls.Where(c => c.RunId == run && c.Task == LlmTask.Cleanup).ToList() : [];
        if (clean is { State: CleanTranscriptState.Waiting, WaitingForProviderId: { } waitingFor })
        {
            return await WaitingRowAsync(LlmTask.Cleanup, waitingFor, made);
        }

        return await RowAsync(LlmTask.Cleanup, made, clean is { PartsTotal: > 1 } ? clean.PartsTotal : 0, options, includeSplitAdvice: false);
    }

    private async Task<RecordingAiTaskView?> RowAsync(LlmTask task, List<LlmCall> made, int parts, IReadOnlyList<ModelInUse> options, bool includeSplitAdvice)
    {
        if (made.Count == 0)
        {
            return null;
        }

        var last = made[^1];
        var byFallback = last.ByFallback;
        return new RecordingAiTaskView(
            Key(task),
            Label(task),
            WhereLabel(last.Where),
            last.ModelLabel,
            last.ProviderName,
            TokenLabels.InOut(made.Sum(c => (long)c.InputTokens), made.Sum(c => (long)c.OutputTokens)),
            CostLabel(made),
            byFallback,
            byFallback ? FallbackNote(task, options) : null,
            parts > 1 ? await SplitNoteAsync(last, parts, includeSplitAdvice) : null,
            null);
    }

    private async Task<RecordingAiTaskView> WaitingRowAsync(LlmTask task, Guid providerId, List<LlmCall> made)
    {
        var provider = await providers.GetAsync(providerId, CancellationToken.None);
        var last = made.Count > 0 ? made[^1] : null;
        var name = provider?.Name ?? last?.ProviderName ?? "the AI model";
        return new RecordingAiTaskView(
            Key(task),
            Label(task),
            WhereLabel(provider?.Where ?? last?.Where ?? ModelWhere.Cloud),
            last?.ModelLabel ?? NOTHING,
            name,
            "Waiting",
            NOTHING,
            false,
            null,
            null,
            name);
    }

    private async Task<string> SplitNoteAsync(LlmCall last, int parts, bool includeAdvice)
    {
        var context = await db.LlmModels.AsNoTracking()
            .Where(m => m.ProviderId == last.ProviderId && m.ModelId == last.ModelId)
            .Select(m => (int?)m.ContextTokens)
            .SingleOrDefaultAsync();
        var holds = context is > 0 ? $"the model holds {TokenLabels.Context(context.Value)}" : "the model's context is small";
        return $"Split into {parts} parts: {holds}" + (includeAdvice ? ", so a split summary can miss links between parts" : string.Empty);
    }

    private static string FallbackNote(LlmTask task, IReadOnlyList<ModelInUse> options)
    {
        var main = options.FirstOrDefault(o => o.Role == $"The {Label(task)} model");
        return main == null ? "Made by the fallback" : $"Made by the fallback: {main.Model.ModelLabel} could not be used";
    }

    private static string CostLabel(List<LlmCall> calls) =>
        calls.All(c => c.CostUsd == null) ? UNKNOWN : MoneyLabels.Cost(calls.Sum(c => c.CostUsd ?? 0m));

    // "—" when nothing ran or no cost is known, so the golden's string shape always holds.
    private static string TotalLabel(List<LlmCall> calls) =>
        calls.All(c => c.CostUsd == null) ? NOTHING : MoneyLabels.Cost(calls.Sum(c => c.CostUsd ?? 0m));

    private static string Footnote(List<LlmCall> calls)
    {
        var notes = new List<string> { "Server's models." };
        if (calls.Any(c => c.CostSource == CostSource.Reported))
        {
            notes.Add("Cost as OpenRouter reported it.");
        }

        if (calls.Any(c => c.CostSource == CostSource.Priced))
        {
            notes.Add("Cost from the model's listed prices.");
        }

        if (calls.Any(c => c.CostSource == CostSource.Unknown))
        {
            notes.Add("Some costs are not known.");
        }

        return string.Join(' ', notes);
    }

    private RegenerateView Regenerate(IReadOnlyList<ModelInUse> options) => new(
        [.. options.Select(Option)],
        caller.IsAdminInBrowser);

    // A summary is what gets regenerated, so the estimate is for one recorded hour of summarising.
    private static RegenerateOptionView Option(ModelInUse option)
    {
        var model = option.Model;
        var isLocal = model.Where == ModelWhere.Local;
        var cost = PerHourEstimate.Label("summary", model.Prices?.InputPerMillion, model.Prices?.OutputPerMillion, isLocal);
        var costLabel = isLocal || model.Prices == null ? cost : "≈ " + cost;
        var subLabel = isLocal ? $"{model.ProviderName} · Local · {cost}" : $"{option.Role} · {costLabel}";
        return new RegenerateOptionView(
            new ModelRefView(model.Ref.ProviderId, model.Ref.ModelId),
            $"Regenerate with {model.ModelLabel}",
            subLabel,
            costLabel,
            WhereLabel(model.Where));
    }

    private static string Key(LlmTask task) => task == LlmTask.Cleanup ? "cleanup" : "summary";

    private static string Label(LlmTask task) => task == LlmTask.Cleanup ? "Clean-up" : "Summary";

    private static string WhereLabel(ModelWhere where) => where == ModelWhere.Local ? "local" : "cloud";
}
