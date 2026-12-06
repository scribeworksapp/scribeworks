namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

/// <summary>Cleans raw segments with the AI model. The engine owns the per-part retries.</summary>
public interface ICleanupEngine
{
    Task<CleanupOutput> CleanAsync(CleanupInput input, IProgress<CleanupProgress> progress, CancellationToken cancellationToken);
}
