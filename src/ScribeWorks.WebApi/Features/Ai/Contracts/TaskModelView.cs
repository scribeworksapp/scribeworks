using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>The model of one task on Settings &gt; AI (L3). Task is default, summary or cleanup. UsesDefault is true when the task has no model of its own.</summary>
public record TaskModelView(
    [param: PhoneValues("default", "summary", "cleanup")] string Task,
    string TaskLabel,
    bool UsesDefault,
    ModelRefView? Model,
    string? ModelLabel,
    string? ProviderName,
    [param: PhoneValues("local", "cloud")] string? Where,
    ModelRefView? Fallback,
    string? FallbackLabel,
    string? FallbackProviderName,
    [param: PhoneValues("local", "cloud")] string? FallbackWhere,
    string PerHourLabel,
    string? Note,
    bool Locked);
