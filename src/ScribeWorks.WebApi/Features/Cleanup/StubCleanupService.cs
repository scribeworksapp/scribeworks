using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Cleanup;

#pragma warning disable S1135 // The TODO marks temporary behaviour, as the brief asks.
// TODO: replaced by the real service. It runs the real guards, then only queues the job and returns the stub view.
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(ICleanupService))]
public sealed class StubCleanupService(CleanupGuards guards, ICleanupViews views, ICleanupQueue queue, ICurrentUser currentUser) : ICleanupService
{
    public async Task<CleanupView> GetAsync(Guid recordingId)
    {
        await guards.OwnedRecordingAsync(recordingId);
        return await views.ViewAsync(recordingId);
    }

    public async Task<ChangesView> ChangesAsync(Guid recordingId)
    {
        await guards.OwnedRecordingAsync(recordingId);
        return await views.ChangesAsync(recordingId) ?? throw new NotFoundException("There is no clean text for this recording yet.");
    }

    public async Task<CleanupView> RequestAsync(Guid recordingId, string? mode, int? partIndex)
    {
        await guards.OwnedRecordingAsync(recordingId);
        var chosen = CleanupGuards.Mode(mode);
        await guards.PartAsync(recordingId, partIndex);
        await guards.ModelAsync();
        await queue.EnqueueAsync(new CleanupJob(recordingId, CleanupJobReason.Requested, chosen, partIndex, currentUser.Id));
        return await views.ViewAsync(recordingId);
    }
}
