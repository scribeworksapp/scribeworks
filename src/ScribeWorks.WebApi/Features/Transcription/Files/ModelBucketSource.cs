using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// The model bucket of this server: present when the blob store is S3, absent when it is the folder store, and then the model
// files stay on this instance alone.
[RegisterSingleton(For = typeof(IModelBucketSource))]
public sealed class ModelBucketSource : IModelBucketSource, IDisposable
{
    private readonly S3ModelBucket? _bucket;

    public ModelBucketSource(IBlobStore blobs)
    {
        if (blobs is S3BlobStore s3)
        {
            _bucket = new S3ModelBucket(s3.Connection);
        }
    }

    public IModelBucket? Bucket => _bucket;

    public void Dispose() => _bucket?.Dispose();
}
