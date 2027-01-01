using System.Text.RegularExpressions;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Features.Backups.Admin;

// Where this server keeps audio, as far as a backup destination has to know.
[RegisterPerRequest]
public sealed partial class BackupAudioLocation(IConfiguration configuration)
{
    // Null when audio is in a folder.
    public S3BlobConnection? S3 =>
        configuration[BlobStoreSetup.S3_CONNECTION_SETTING] is { } value && !string.IsNullOrWhiteSpace(value)
            ? S3BlobConnection.Parse(value)
            : null;

    public string Folder => FileBlobStore.RootOf(configuration);

    // The same bucket on the same server. Amazon S3 itself is the one with no address, or with its own address typed out.
    public bool SharesBucket(string? bucket, string? endpointUrl) =>
        S3 is { } audio
        && string.Equals(audio.Bucket, bucket, StringComparison.Ordinal)
        && Address(audio.ServiceUrl?.AbsoluteUri) == Address(endpointUrl);

    private static string? Address(string? url)
    {
        if (url == null)
        {
            return null;
        }
        var address = new Uri(url);
        return address.IsDefaultPort && AmazonHost().IsMatch(address.Host) ? null : address.AbsoluteUri.TrimEnd('/');
    }

    // s3.amazonaws.com and its regional and dual-stack forms.
    [GeneratedRegex(@"^s3([.-][a-z0-9-]+)*\.amazonaws\.com(\.cn)?$", RegexOptions.CultureInvariant)]
    private static partial Regex AmazonHost();
}
