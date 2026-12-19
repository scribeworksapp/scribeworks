using Agoda.IoC.Core;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Speakers;

// Stand-in: every speaker is unknown, until the real unmatching replaces this class.
[RegisterPerRequest(For = typeof(ISpeakerUnmatching))]
public sealed class SpeakerUnmatching : ISpeakerUnmatching
{
    public Task UnmatchAsync(Guid recordingId, Guid speakerId) => throw new NotFoundException("Speaker not found.");
}
