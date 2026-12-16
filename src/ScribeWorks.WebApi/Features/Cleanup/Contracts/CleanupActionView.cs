using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>The button on a banner. Kind is retry, retryPart, cleanUpAgain, cleanUp or setUp; PartIndex is set only for retryPart.</summary>
public record CleanupActionView([param: PhoneValues("retry", "retryPart", "cleanUpAgain", "cleanUp", "setUp")] string Kind, string Label, int? PartIndex);
