using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Ai.Usage;

// Calls for the usage tests: a call on a recording in a month, with the tokens and cost the test cares about.
public static class UsageTestData
{
    public static Task<LlmCall> CallAsync(
        AiKit ai,
        Guid providerId,
        Guid? recordingId,
        DateTimeOffset at,
        LlmTask task = LlmTask.Summary,
        LlmCallKind kind = LlmCallKind.Run,
        int input = 1000,
        int output = 200,
        decimal? cost = 0.5m,
        ModelWhere where = ModelWhere.Cloud,
        bool byFallback = false,
        string providerName = "Test provider",
        Guid? userId = null)
        => ai.CallAsync(providerId, c =>
        {
            c.RecordingId = recordingId;
            c.UserId = userId;
            c.At = at;
            c.Task = task;
            c.Kind = kind;
            c.InputTokens = input;
            c.OutputTokens = output;
            c.CostUsd = cost;
            c.CostSource = cost == 0m ? CostSource.Free : CostSource.Reported;
            c.Where = where;
            c.ByFallback = byFallback;
            c.ProviderName = providerName;
        });

    public static DateTimeOffset On(int year, int month, int day) => new(year, month, day, 12, 0, 0, TimeSpan.Zero);
}
