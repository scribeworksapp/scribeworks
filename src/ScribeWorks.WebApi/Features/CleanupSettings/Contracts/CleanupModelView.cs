namespace ScribeWorks.WebApi.Features.CleanupSettings.Contracts;

// State is "working" or "notSetUp". Address is null when not set up.
public sealed record CleanupModelView(string State, string Label, string? Address, bool CanEdit);
