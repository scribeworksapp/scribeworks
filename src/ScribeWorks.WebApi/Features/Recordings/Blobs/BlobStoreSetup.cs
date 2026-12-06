using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Features.Recordings.Blobs;

public static class BlobStoreSetup
{
    public const string S3_CONNECTION_SETTING = "SCRIBEWORKS_BLOB_S3_CONNECTION";

    public static IServiceCollection AddScribeWorksBlobStore(this IServiceCollection services)
    {
        services.RemoveAll<IBlobStore>();
        services.AddSingleton<IBlobStore>(provider =>
        {
            var configuration = provider.GetRequiredService<IConfiguration>();
            var s3 = configuration[S3_CONNECTION_SETTING];
            if (!string.IsNullOrWhiteSpace(s3))
            {
                return new S3BlobStore(S3BlobConnection.Parse(s3));
            }

            return new FileBlobStore(configuration);
        });
        services.AddSingleton<IHostedService, BlobStoreStartup>();
        return services;
    }
}