using Agoda.IoC.Core;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Agents;

// The links a tool result carries back to a recording and to a moment in it (D5), against IPublicUrls.Base.
[RegisterPerRequest]
public sealed class RecordingLinks(IPublicUrls urls)
{
    // {public}/recordings/{id}
    public string For(Guid id) => $"{urls.Base}/recordings/{id}";

    // The recording's link plus ?t=<whole seconds>, rounded down.
    public string At(Guid id, long startMs) => $"{For(id)}?t={startMs / 1000}";
}
