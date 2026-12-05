using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerNaming
{
    // A null name goes back to "Speaker N". Changes data only.
    Task RenameAsync(Guid recordingId, Guid speakerId, RenameSpeakerRequest request);
}

// S1135 flags the marker as an error; it stays until the real class replaces this one.
#pragma warning disable S1135
[RegisterPerRequest(For = typeof(ISpeakerNaming))]
public class SpeakerNaming(ISpeakerGuard guard) : ISpeakerNaming
{
    // TODO: set the speaker's name.
    public async Task RenameAsync(Guid recordingId, Guid speakerId, RenameSpeakerRequest request) => await guard.FindEditableAsync(recordingId);
}
#pragma warning restore S1135
