namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>A part the model could not clean. FromLabel and ToLabel are the clock times of its first and last segment.</summary>
public record FailedPartView(int PartIndex, string FromLabel, string ToLabel);
