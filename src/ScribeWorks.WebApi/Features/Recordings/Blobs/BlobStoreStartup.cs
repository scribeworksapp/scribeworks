using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Features.Recordings.Blobs;

// Logs the chosen store and refuses to start when S3 is configured for a bucket that is not there.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class BlobStoreStartup(IServiceProvider services, ILogger<BlobStoreStartup> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        var configuration = services.GetRequiredService<IConfiguration>();
        var store = services.GetRequiredService<IBlobStore>();
        if (store is S3BlobStore s3)
        {
            logger.LogInformation("Blob store: S3 ({Description})", s3.Connection.ToString());
            await s3.EnsureBucketExistsAsync(cancellationToken);
            return;
        }

        var folder = configuration[FileBlobStore.BLOB_PATH_SETTING] is { Length: > 0 } path ? path : "/data/blobs";
        logger.LogInformation("Blob store: folder ({Folder})", folder);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}