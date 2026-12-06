namespace ScribeWorks.WebApi.Features.Recordings.Blobs;

public static class BlobStoreSetup
{
    // The S3 store, chosen by SCRIBEWORKS_BLOB_S3_CONNECTION, comes next and takes over the folder store's registration.
    public static IServiceCollection AddScribeWorksBlobStore(this IServiceCollection services) => services;
}