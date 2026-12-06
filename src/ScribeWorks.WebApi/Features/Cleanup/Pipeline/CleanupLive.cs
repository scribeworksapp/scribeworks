using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Features.Cleanup.Pipeline;

// Tells the owner's open screens to re-read a recording. Best effort, like every live send.
internal static class CleanupLive
{
    public static async Task SendAsync(ILiveEvents live, Guid ownerId, Guid recordingId, ILogger logger, CancellationToken cancellationToken)
    {
        try
        {
            await live.ToPersonAsync(ownerId, new RecordingChanged(recordingId), cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not send the live event for the clean-up of recording {RecordingId}", recordingId);
        }
    }
}
