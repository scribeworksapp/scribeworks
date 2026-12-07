using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Ai.RecordingAi;

// A recording's AI card (L5). Only the recording's owner reads it.
public interface IRecordingAi
{
    // NotFoundException for anyone but the owner, and for a deleted recording.
    Task<RecordingAiView> GetAsync(Guid recordingId);
}
