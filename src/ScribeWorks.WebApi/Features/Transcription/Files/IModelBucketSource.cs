namespace ScribeWorks.WebApi.Features.Transcription.Files;

public interface IModelBucketSource
{
    // Null when the instances of this server share no bucket.
    IModelBucket? Bucket { get; }
}
