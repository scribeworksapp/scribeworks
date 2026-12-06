namespace ScribeWorks.WebApi.Features.Cleanup;

/// <summary>Where clean-up work is queued: after upload, on request and after a vocabulary change.</summary>
public interface ICleanupQueue
{
    Task EnqueueAsync(CleanupJob job);
}
