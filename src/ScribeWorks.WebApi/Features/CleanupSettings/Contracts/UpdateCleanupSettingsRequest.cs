namespace ScribeWorks.WebApi.Features.CleanupSettings.Contracts;

// PUT /api/settings/cleanup. A field left out keeps its value.
public sealed record UpdateCleanupSettingsRequest(bool? AutoCleanUp, string? OpenIn, string? DefaultMode);
