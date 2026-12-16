using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.CleanupSettings.Contracts;

// PUT /api/settings/cleanup. A field left out keeps its value.
public sealed record UpdateCleanupSettingsRequest(bool? AutoCleanUp, [param: PhoneValues("clean", "raw")] string? OpenIn, [param: PhoneValues("verbatim", "light", "polished")] string? DefaultMode);
