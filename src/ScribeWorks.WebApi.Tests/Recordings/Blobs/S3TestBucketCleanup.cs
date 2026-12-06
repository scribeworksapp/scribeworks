using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

// Registers each sw-test-* bucket at creation and deletes every registered bucket in DisposeAllAsync, even after failures.
internal sealed class S3TestBucketCleanup
{
    private readonly List<S3BlobConnection> _buckets = [];

    public async Task<S3BlobConnection> CreateAsync(string prefix = "")
    {
        var connection = await S3TestBuckets.NewBucketAsync(prefix);
        _buckets.Add(connection);
        return connection;
    }

    public async Task DisposeAllAsync()
    {
        foreach (var connection in _buckets.ToArray())
        {
            try
            {
                await S3TestBuckets.DeleteBucketAsync(connection);
            }
            catch
            {
                // A later bucket must still be deleted.
            }
        }

        _buckets.Clear();
    }
}