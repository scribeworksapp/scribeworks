using System.Xml.Linq;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.AspNetCore.DataProtection.Repositories;
using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// A Data Protection key ring on the blob store's S3 connection, one object per key under its own prefix, so keys, audio and
// models never meet. IXmlRepository is synchronous, so these calls block; Data Protection caches the ring and reads it about
// once a day. Every failure throws: an empty answer would make Data Protection start a new ring.
#pragma warning disable AG0032
public sealed class S3KeyRepository(S3BlobConnection blobConnection) : IXmlRepository, IDisposable
{
    public const string PREFIX = "voice-keys/";

    private readonly AmazonS3Client _client = S3BlobStore.CreateClient(blobConnection);

    private readonly string _prefix = blobConnection.Prefix + PREFIX;

    public IReadOnlyCollection<XElement> GetAllElements() => ReadAllAsync().GetAwaiter().GetResult();

    public void StoreElement(XElement element, string friendlyName)
        => _client.PutObjectAsync(new PutObjectRequest
        {
            BucketName = blobConnection.Bucket,
            Key = $"{_prefix}{friendlyName}.xml",
            ContentBody = element.ToString(SaveOptions.DisableFormatting),
            ContentType = "application/xml",
        }).GetAwaiter().GetResult();

    public void Dispose() => _client.Dispose();

    private async Task<IReadOnlyCollection<XElement>> ReadAllAsync()
    {
        var elements = new List<XElement>();
        var request = new ListObjectsV2Request { BucketName = blobConnection.Bucket, Prefix = _prefix };
        ListObjectsV2Response page;
        do
        {
            page = await _client.ListObjectsV2Async(request);
            foreach (var entry in page.S3Objects ?? [])
            {
                using var response = await _client.GetObjectAsync(blobConnection.Bucket, entry.Key);
                elements.Add(await XElement.LoadAsync(response.ResponseStream, LoadOptions.None, CancellationToken.None));
            }

            request.ContinuationToken = page.NextContinuationToken;
        }
        while (page.IsTruncated == true);

        return elements;
    }
}
