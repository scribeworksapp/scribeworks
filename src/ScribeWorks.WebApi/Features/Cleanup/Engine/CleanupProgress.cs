namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// Reported after each part the engine finishes.
public sealed record CleanupProgress(int PartsDone, int PartsTotal);
