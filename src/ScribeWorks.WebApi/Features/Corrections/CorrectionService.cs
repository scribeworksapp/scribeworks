using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// The stand-in until the real one lands: it checks the recording is the caller's and answers with the recording's page in the final shape.
[RegisterPerRequest(For = typeof(ICorrectionService))]
public class CorrectionService(ISpeakerGuard guard, IRecordingService recordings) : ICorrectionService
{
    public async Task<CorrectionResultView> CorrectAsync(Guid recordingId, int index, CorrectLineRequest request)
    {
        await guard.FindAsync(recordingId);

#pragma warning disable S1135
        // TODO: save the correction, matching the clean line, and return the row it wrote and the vocabulary rule it offers.
#pragma warning restore S1135
        return new CorrectionResultView(Guid.NewGuid(), await recordings.GetAsync(recordingId), null);
    }

    public async Task<CorrectionResultView> UndoAsync(Guid recordingId, Guid correctionId)
    {
        await guard.FindAsync(recordingId);

#pragma warning disable S1135
        // TODO: undo the row and return the undo row it wrote.
#pragma warning restore S1135
        return new CorrectionResultView(Guid.NewGuid(), await recordings.GetAsync(recordingId), null);
    }
}
