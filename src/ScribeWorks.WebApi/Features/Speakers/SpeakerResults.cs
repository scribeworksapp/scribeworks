using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Features.Speakers;

// Writes what a finished run found.
public interface ISpeakerResults
{
    // Writes the speakers and machine labels for a finished run. It doesn't touch the run's state.
    Task ApplyAsync(Guid recordingId, IReadOnlyList<SpeakerTurn> turns, bool keepFixes);
}

// S1135 flags the marker as an error; it stays until the real class replaces this one.
#pragma warning disable S1135
[RegisterPerRequest(For = typeof(ISpeakerResults))]
public class SpeakerResults : ISpeakerResults
{
    // TODO: write speakers and machine labels from the turns.
    public Task ApplyAsync(Guid recordingId, IReadOnlyList<SpeakerTurn> turns, bool keepFixes)
        => throw new NotSupportedException("Saving speakers isn't built yet.");
}
#pragma warning restore S1135
