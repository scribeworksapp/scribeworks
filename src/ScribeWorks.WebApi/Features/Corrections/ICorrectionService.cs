using ScribeWorks.WebApi.Features.Corrections.Contracts;

namespace ScribeWorks.WebApi.Features.Corrections;

// Saves a person's correction of a line, and undoes one.
public interface ICorrectionService
{
    // 404 for someone else's recording, 403 not_joined, 409 no_audio, 409 cleanup_running, 409 line_changed (with the line as it reads now).
    Task<CorrectionResultView> CorrectAsync(Guid recordingId, int index, CorrectLineRequest request);

    // 404, 409 line_changed.
    Task<CorrectionResultView> UndoAsync(Guid recordingId, Guid correctionId);
}
