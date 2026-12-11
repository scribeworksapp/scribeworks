namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Finds who spoke when in an audio file. When asked, it also returns one voice per speaker. Those voices exist for one run, in
// memory, for matching the recording owner's own voice profile only (D15); nothing about a voice is stored by the diarizer.
public interface ISpeakerDiarizer
{
    string EngineLabel { get; }

    // Throws DiarizationException for a failure a person should read. Progress is 0 to 100. Voices are empty unless wantVoices.
    Task<Diarization> DiarizeAsync(string audioPath, int? expectedSpeakers, bool wantVoices, IProgress<int> progress, CancellationToken cancellationToken);
}
