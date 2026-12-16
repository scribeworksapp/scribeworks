using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>One task on a recording's AI card (W13, P11). Task is default, summary or cleanup. WaitingFor names the provider a task waits for.</summary>
public record RecordingAiTaskView(
    [param: PhoneValues("summary", "cleanup")] string Task,
    string Label,
    [param: PhoneValues("local", "cloud")] string Where,
    string ModelLabel,
    string ProviderName,
    string TokensLabel,
    string CostLabel,
    bool ByFallback,
    string? FallbackNote,
    string? SplitNote,
    string? WaitingFor);
