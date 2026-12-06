using ScribeWorks.WebApi.Features.Cleanup.Contracts;

namespace ScribeWorks.WebApi.Features.Cleanup;

// The caller's clean-up (C-CL2 to C-CL4). Every method is scoped to the caller's own recordings: someone else's, a deleted one or an
// unknown id is a NotFoundException (404). Guards live in CleanupGuards.
public interface ICleanupService
{
    Task<CleanupView> GetAsync(Guid recordingId);

    // A NotFoundException when the recording has no clean text.
    Task<ChangesView> ChangesAsync(Guid recordingId);

    // Clean up now, in another mode, or retry one failed part: queues a job and returns the view with the new state (202).
    // An unknown mode or part is a BadRequestException, no model a ConflictException.
    Task<CleanupView> RequestAsync(Guid recordingId, string? mode, int? partIndex);
}
