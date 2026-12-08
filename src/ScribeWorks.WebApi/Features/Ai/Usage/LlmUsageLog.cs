using Agoda.IoC.Core;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Ai.Usage;

// Writes one LlmCall row per call. The cost is, in order: what the provider reported (OpenRouter), the model's prices times the
// tokens, free for a local model, otherwise unknown. Names and labels are copied onto the row, so a later rename or removal doesn't
// change history. No text and no key is stored.
[RegisterSingleton(For = typeof(ILlmUsageLog))]
public sealed class LlmUsageLog(IServiceScopeFactory scopes) : ILlmUsageLog
{
    private const decimal TOKENS_PER_PRICE_UNIT = 1_000_000m;

    public async Task RecordAsync(LlmCallRecord call, CancellationToken cancellationToken)
    {
        var (cost, source) = CostOf(call);
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.LlmCalls.Add(new LlmCall
        {
            Id = Guid.NewGuid(),
            RunId = call.Run.RunId,
            RecordingId = call.Run.RecordingId,
            Task = call.Run.Task,
            Kind = call.Run.Kind,
            UserId = call.Run.UserId,
            ProviderId = call.Model.Ref.ProviderId,
            ModelId = call.Model.Ref.ModelId,
            ProviderName = call.Model.ProviderName,
            ModelLabel = call.Model.ModelLabel,
            Where = call.Model.Where,
            InputTokens = call.Usage.InputTokens,
            OutputTokens = call.Usage.OutputTokens,
            CostUsd = cost,
            CostSource = source,
            ByFallback = call.ByFallback,
            At = call.At,
        });
        await db.SaveChangesAsync(cancellationToken);
    }

    private static (decimal? Cost, CostSource Source) CostOf(LlmCallRecord call)
    {
        if (call.Usage.ReportedCostUsd is { } reported)
        {
            return (reported, CostSource.Reported);
        }

        if (call.Model.Prices is { } prices)
        {
            var priced = ((call.Usage.InputTokens * prices.InputPerMillion) + (call.Usage.OutputTokens * prices.OutputPerMillion)) / TOKENS_PER_PRICE_UNIT;
            return (priced, CostSource.Priced);
        }

        return call.Model.Where == ModelWhere.Local ? (0m, CostSource.Free) : (null, CostSource.Unknown);
    }
}
