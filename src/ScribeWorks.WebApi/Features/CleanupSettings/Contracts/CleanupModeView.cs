using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.CleanupSettings.Contracts;

// Id is "verbatim", "light" or "polished".
public sealed record CleanupModeView([param: PhoneValues("verbatim", "light", "polished")] string Id, string Label, string Description, string Example);
