using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.CleanupSettings.Contracts;

// State is "working" or "notSetUp". Address is null when not set up.
public sealed record CleanupModelView([param: PhoneValues("working", "notSetUp")] string State, string Label, string? Address, bool CanEdit);
