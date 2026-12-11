using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

// A diarizer whose models are missing, as the real one is on a server that never fetched them.
public sealed class ThrowingSpeakerDiarizer : ISpeakerDiarizer
{
    public string EngineLabel => "missing-models";

    public Task<Diarization> DiarizeAsync(string audioPath, int? expectedSpeakers, bool wantVoices, IProgress<int> progress, CancellationToken cancellationToken)
    {
        SpeakerModels.RequireFiles(Path.Combine(Path.GetTempPath(), $"no-speaker-models-{Guid.NewGuid():N}"));
        throw new InvalidOperationException("RequireFiles should have thrown.");
    }
}
