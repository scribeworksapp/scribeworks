using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

// The saving step at the boundary, failing the way a bug would.
public sealed class ThrowingSpeakerResults : ISpeakerResults
{
    public Task<IReadOnlyDictionary<int, int>> ApplyAsync(Guid recordingId, IReadOnlyList<SpeakerTurn> turns, bool keepFixes, IReadOnlyList<int?>? segmentClusters = null)
        => throw new InvalidOperationException("secret detail that must never reach a person");
}
