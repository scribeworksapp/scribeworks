namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Finds who spoke when in an audio file. It returns turns only: no embedding or voice print leaves it, and nothing about a
// voice is stored.
public interface ISpeakerDiarizer
{
    string EngineLabel { get; }

    // Throws DiarizationException for a failure a person should read. Progress is 0 to 100.
    Task<IReadOnlyList<SpeakerTurn>> DiarizeAsync(string audioPath, int? expectedSpeakers, IProgress<int> progress, CancellationToken cancellationToken);
}
