namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>The button on a banner. Kind is retry, retryPart, cleanUpAgain, cleanUp or setUp; PartIndex is set only for retryPart.</summary>
public record CleanupActionView(string Kind, string Label, int? PartIndex);
