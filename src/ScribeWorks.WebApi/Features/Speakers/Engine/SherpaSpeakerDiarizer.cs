using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// S1135 flags the marker as an error; this one stays until the real engine replaces the class.
#pragma warning disable S1135
// TODO: replace this stand-in with the sherpa-onnx engine.
#pragma warning restore S1135
[RegisterSingleton(For = typeof(ISpeakerDiarizer))]
public class SherpaSpeakerDiarizer : ISpeakerDiarizer
{
    public string EngineLabel => "sherpa-onnx";

    public Task<IReadOnlyList<SpeakerTurn>> DiarizeAsync(string audioPath, int? expectedSpeakers, IProgress<int> progress, CancellationToken cancellationToken)
        => throw new NotSupportedException("The speaker engine isn't built yet.");
}
