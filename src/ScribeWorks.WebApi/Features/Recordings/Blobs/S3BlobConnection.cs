using System.Data.Common;

namespace ScribeWorks.WebApi.Features.Recordings.Blobs;

// SCRIBEWORKS_BLOB_S3_CONNECTION, parsed. Settings are name=value pairs separated by semicolons: bucket, region, serviceUrl,
// accessKey, secretKey, forcePathStyle, prefix and anonymous. bucket is required, and so is region or serviceUrl (an
// S3-compatible service such as RustFS, MinIO or R2 needs only its URL). accessKey and secretKey come as a pair; leave both
// out to use the AWS SDK's default credential chain (IAM role, environment, profile). anonymous=true sends each request
// unsigned instead, for a store that identifies the caller itself. It cannot be combined with keys. prefix goes in front of
// every key as given.
public sealed record S3BlobConnection(
    string Bucket,
    string? Region,
    Uri? ServiceUrl,
    string? AccessKey,
    string? SecretKey,
    bool ForcePathStyle,
    string Prefix,
    bool Anonymous = false)
{
    public const string SETTING = BlobStoreSetup.S3_CONNECTION_SETTING;

    private static readonly string[] Known = ["bucket", "region", "serviceUrl", "accessKey", "secretKey", "forcePathStyle", "prefix", "anonymous"];

    public static S3BlobConnection Parse(string connectionString)
    {
        var builder = new DbConnectionStringBuilder();
        try
        {
            builder.ConnectionString = connectionString;
        }
        catch (ArgumentException)
        {
            throw new FormatException($"{SETTING} is not a valid connection string.");
        }

        var unknown = builder.Keys.Cast<string>().FirstOrDefault(key => !Known.Contains(key, StringComparer.OrdinalIgnoreCase));
        if (unknown is not null)
        {
            throw new FormatException($"{SETTING} has an unknown setting '{unknown}'.");
        }

        var bucket = Value(builder, "bucket") ?? throw new FormatException($"{SETTING} needs a bucket.");
        var region = Value(builder, "region");
        var serviceUrlText = Value(builder, "serviceUrl");
        Uri? serviceUrl = null;
        if (serviceUrlText is not null
            && (!Uri.TryCreate(serviceUrlText, UriKind.Absolute, out serviceUrl) || serviceUrl.Scheme is not ("http" or "https")))
        {
            throw new FormatException($"{SETTING} has a serviceUrl that is not an http(s) URL.");
        }

        if (region is null && serviceUrl is null)
        {
            throw new FormatException($"{SETTING} needs a region or a serviceUrl.");
        }

        var accessKey = Value(builder, "accessKey");
        var secretKey = Value(builder, "secretKey");
        if ((accessKey is null) != (secretKey is null))
        {
            throw new FormatException($"{SETTING} needs accessKey and secretKey together, or neither.");
        }

        var forcePathStyleText = Value(builder, "forcePathStyle");
        var forcePathStyle = false;
        if (forcePathStyleText is not null && !bool.TryParse(forcePathStyleText, out forcePathStyle))
        {
            throw new FormatException($"{SETTING} has a forcePathStyle that is not true or false.");
        }

        var anonymousText = Value(builder, "anonymous");
        var anonymous = false;
        if (anonymousText is not null && !bool.TryParse(anonymousText, out anonymous))
        {
            throw new FormatException($"{SETTING} has an anonymous that is not true or false.");
        }

        if (anonymous && accessKey is not null)
        {
            throw new FormatException($"{SETTING} cannot set anonymous together with accessKey.");
        }

        return new S3BlobConnection(bucket, region, serviceUrl, accessKey, secretKey, forcePathStyle, Value(builder, "prefix") ?? "", anonymous);
    }

    public override string ToString()
        => $"bucket={Bucket};region={Region};serviceUrl={ServiceUrl};accessKey={AccessKey};"
           + $"secretKey={(SecretKey is null ? "" : "***")};forcePathStyle={ForcePathStyle};prefix={Prefix};anonymous={Anonymous}";

    private static string? Value(DbConnectionStringBuilder builder, string key)
        => builder.TryGetValue(key, out var value) && value is string text && !string.IsNullOrWhiteSpace(text) ? text.Trim() : null;
}