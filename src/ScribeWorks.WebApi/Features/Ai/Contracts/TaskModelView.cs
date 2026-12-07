namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>The model of one task on Settings &gt; AI (L3). Task is default, summary or cleanup. UsesDefault is true when the task has no model of its own.</summary>
public record TaskModelView(
    string Task,
    string TaskLabel,
    bool UsesDefault,
    ModelRefView? Model,
    string? ModelLabel,
    string? ProviderName,
    string? Where,
    ModelRefView? Fallback,
    string? FallbackLabel,
    string? FallbackProviderName,
    string? FallbackWhere,
    string PerHourLabel,
    string? Note,
    bool Locked);
