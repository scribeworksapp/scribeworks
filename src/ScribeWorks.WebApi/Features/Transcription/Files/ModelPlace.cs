namespace ScribeWorks.WebApi.Features.Transcription.Files;

// Where a local speech model's files are. OnInstance means on this instance's disk, ready to open.
public enum ModelPlace
{
    NotDownloaded,
    Downloading,
    InBucket,
    OnInstance,
}
