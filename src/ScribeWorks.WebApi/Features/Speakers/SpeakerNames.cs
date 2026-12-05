using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Speakers.Contracts;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerNames
{
    // The caller's own names starting with the prefix, most used first, at most 8.
    Task<SpeakerNamesView> SuggestAsync(string prefix);
}

// S1135 flags the marker as an error; it stays until the real class replaces this one.
#pragma warning disable S1135
[RegisterPerRequest(For = typeof(ISpeakerNames))]
public class SpeakerNames : ISpeakerNames
{
    // TODO: list the names the caller has used on their recordings.
    public Task<SpeakerNamesView> SuggestAsync(string prefix) => Task.FromResult(new SpeakerNamesView([]));
}
#pragma warning restore S1135
