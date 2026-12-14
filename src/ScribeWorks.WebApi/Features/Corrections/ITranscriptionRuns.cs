using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// The transcription runs of a recording (D31): one row per transcription, never overwritten, so a correction can say which speech
// model made the words.
public interface ITranscriptionRuns
{
    // Adds the run to the caller's context and does not save it: the caller's own save writes it with the recording, so a
    // recording is never stored without its run. The run's CreatedAt is always later than the recording's earlier runs, so LatestAsync is
    // deterministic whatever the clock does. Engine and PhoneName are the recording's, so set them first.
    Task<TranscriptionRun> RecordAsync(Recording recording, TranscriptionDetailsInput? details, TranscriptionRunSource source);

    // The newest run of the recording, or null when it has none.
    Task<TranscriptionRun?> LatestAsync(Guid recordingId);
}
