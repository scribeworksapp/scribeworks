using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// Help improve transcription: the person's opt-in and the admin's server switch.
public interface IImproveTranscription
{
    Task<ImproveTranscriptionView> ViewAsync();

    // Joins or leaves. 409 improve_transcription_off when joining while the server switch is off, 409 no_audio_on_server when joining
    // with no recording that has audio. Leaving keeps the person's corrections (D16); joining again counts them again (D27).
    Task<ImproveTranscriptionView> SetAsync(bool joined);

    // The server switch is on, the person has joined, the recording is theirs and it has audio on the server.
    Task<bool> CanCorrectAsync(Guid userId, Recording recording);

    Task<bool> IsEnabledAsync();
}
