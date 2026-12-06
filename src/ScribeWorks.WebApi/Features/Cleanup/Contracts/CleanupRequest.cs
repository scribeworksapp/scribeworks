namespace ScribeWorks.WebApi.Features.Cleanup.Contracts;

/// <summary>C-CL4. Mode is verbatim, light or polished (absent: the caller's default). PartIndex retries one failed part.</summary>
public record CleanupRequest(string? Mode, int? PartIndex);
