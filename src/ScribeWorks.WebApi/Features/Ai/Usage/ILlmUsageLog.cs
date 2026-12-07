namespace ScribeWorks.WebApi.Features.Ai.Usage;

public interface ILlmUsageLog
{
    Task RecordAsync(LlmCallRecord call, CancellationToken cancellationToken);
}
