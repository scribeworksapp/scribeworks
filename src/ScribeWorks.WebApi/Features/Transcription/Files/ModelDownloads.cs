using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// Stand-in: no download runs.
// TODO: the background downloads that report progress replace this.
[RegisterSingleton(For = typeof(IModelDownloads))]
public sealed class ModelDownloads : IModelDownloads
{
    public void Start(string modelId)
    {
    }

    public int? Progress(string modelId) => null;
}
