using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// The model bucket of this server: present when the blob store is S3, absent when it is the folder store, and then the model
// files stay on this instance alone. Uploads are staged inside the models folder, which sits on a disk made for big files.
[RegisterSingleton]
public sealed class ModelBucketSource : IDisposable
{
    private readonly S3ModelBucket? _bucket;

    public ModelBucketSource(IBlobStore blobs)
    {
        if (blobs is S3BlobStore s3)
        {
            _bucket = new S3ModelBucket(s3.Connection, SpeechModelFolder.Root);
        }
    }

    public IModelBucket? Bucket => _bucket;

    public void Dispose() => _bucket?.Dispose();
}
