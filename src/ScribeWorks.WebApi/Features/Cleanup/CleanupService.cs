using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Cleanup;

[RegisterPerRequest(For = typeof(ICleanupService))]
public sealed class CleanupService(CleanupGuards guards, ICleanupViews views, ICleanupQueue queue, ICurrentUser currentUser) : ICleanupService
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
