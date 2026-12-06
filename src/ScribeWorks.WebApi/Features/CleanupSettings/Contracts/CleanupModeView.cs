namespace ScribeWorks.WebApi.Features.CleanupSettings.Contracts;

// Id is "verbatim", "light" or "polished".
public sealed record CleanupModeView(string Id, string Label, string Description, string Example);
