using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>One entry of the mode menu. Id is verbatim, light or polished.</summary>
public record CleanupModeView([param: PhoneValues("verbatim", "light", "polished")] string Id, string Label, string Description, bool IsDefault);
