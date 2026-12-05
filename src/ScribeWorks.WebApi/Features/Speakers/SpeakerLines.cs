using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerLines
{
    // A null ToSpeakerId makes a new speaker. Changes data only.
    Task MoveAsync(Guid recordingId, MoveSegmentsRequest request);

    // 400 when AtChar isn't the start of a word inside the text. A null ToSpeakerId gives the second part a new speaker.
    Task SplitAsync(Guid recordingId, int index, SplitSegmentRequest request);
}

// S1135 flags the marker as an error; each one stays until the real class replaces this one.
#pragma warning disable S1135
[RegisterPerRequest(For = typeof(ISpeakerLines))]
public class SpeakerLines(ISpeakerGuard guard) : ISpeakerLines
{
    // TODO: give the lines to the speaker.
    public async Task MoveAsync(Guid recordingId, MoveSegmentsRequest request) => await guard.FindEditableAsync(recordingId);

    // TODO: split the line at the word.
    public async Task SplitAsync(Guid recordingId, int index, SplitSegmentRequest request) => await guard.FindEditableAsync(recordingId);
}
#pragma warning restore S1135
