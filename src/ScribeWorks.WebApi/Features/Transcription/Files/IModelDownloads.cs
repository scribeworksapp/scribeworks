namespace ScribeWorks.WebApi.Features.Transcription.Files;

// Background downloads the admin asked for.
public interface IModelDownloads
{
    void Start(string modelId);

    // The percent of a running download, or null when none runs.
    int? Progress(string modelId);
}
