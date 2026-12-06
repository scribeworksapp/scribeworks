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
        RejectBlankBooleanSegments(connectionString);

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

        var bucket = RequiredValue(builder, "bucket") ?? throw new FormatException($"{SETTING} needs a bucket.");
        var region = OptionalValue(builder, "region");
        var serviceUrlText = OptionalValue(builder, "serviceUrl");
        Uri? serviceUrl = null;
        if (serviceUrlText is not null)
        {
            if (!Uri.TryCreate(serviceUrlText, UriKind.Absolute, out serviceUrl) || serviceUrl.Scheme is not ("http" or "https"))
            {
                throw new FormatException($"{SETTING} has a serviceUrl that is not an http(s) URL.");
            }

            if (!string.IsNullOrEmpty(serviceUrl.UserInfo))
            {
                throw new FormatException($"{SETTING} has a serviceUrl that must not include credentials.");
            }

            serviceUrl = new UriBuilder(serviceUrl) { Query = "", Fragment = "" }.Uri;
        }

        if (region is null && serviceUrl is null)
        {
            throw new FormatException($"{SETTING} needs a region or a serviceUrl.");
        }

        var accessKey = OptionalValue(builder, "accessKey");
        var secretKey = OptionalValue(builder, "secretKey");
        if ((accessKey is null) != (secretKey is null))
        {
            throw new FormatException($"{SETTING} needs accessKey and secretKey together, or neither.");
        }

        var forcePathStyle = ParseBool(builder, "forcePathStyle", defaultValue: false);
        var anonymous = ParseBool(builder, "anonymous", defaultValue: false);

        if (anonymous && accessKey is not null)
        {
            throw new FormatException($"{SETTING} cannot set anonymous together with accessKey.");
        }

        return new S3BlobConnection(bucket, region, serviceUrl, accessKey, secretKey, forcePathStyle, OptionalValue(builder, "prefix") ?? "", anonymous);
    }

    public override string ToString()
        => $"bucket={Bucket};region={Region};serviceUrl={SafeServiceUrl(ServiceUrl)};accessKey={AccessKey};"
           + $"secretKey={(SecretKey is null ? "" : "***")};forcePathStyle={ForcePathStyle};prefix={Prefix};anonymous={Anonymous}";

    private static bool ParseBool(DbConnectionStringBuilder builder, string key, bool defaultValue)
    {
        if (!HasKey(builder, key))
        {
            return defaultValue;
        }

        if (!builder.TryGetValue(key, out var raw) || raw is not string text)
        {
            throw new FormatException(BlankBooleanMessage(key));
        }

        if (string.IsNullOrWhiteSpace(text))
        {
            throw new FormatException(BlankBooleanMessage(key));
        }

        if (!bool.TryParse(text.Trim(), out var parsed))
        {
            throw new FormatException(string.Equals(key, "anonymous", StringComparison.OrdinalIgnoreCase)
                ? $"{SETTING} has an anonymous that is not true or false."
                : $"{SETTING} has a forcePathStyle that is not true or false.");
        }

        return parsed;
    }

    private static string BlankBooleanMessage(string key)
        => string.Equals(key, "anonymous", StringComparison.OrdinalIgnoreCase)
            ? $"{SETTING} has an anonymous that is not true or false."
            : $"{SETTING} has a forcePathStyle that is not true or false.";

    private static bool HasKey(DbConnectionStringBuilder builder, string key)
        => builder.Keys.Cast<string>().Any(name => name.Equals(key, StringComparison.OrdinalIgnoreCase));

    private static string? RequiredValue(DbConnectionStringBuilder builder, string key)
    {
        if (!HasKey(builder, key))
        {
            return null;
        }

        if (!builder.TryGetValue(key, out var value) || value is not string text || string.IsNullOrWhiteSpace(text))
        {
            return null;
        }

        return text.Trim();
    }

    private static string? OptionalValue(DbConnectionStringBuilder builder, string key)
    {
        if (!HasKey(builder, key))
        {
            return null;
        }

        if (!builder.TryGetValue(key, out var value) || value is not string text)
        {
            return null;
        }

        return text;
    }

    private static void RejectBlankBooleanSegments(string connectionString)
    {
        foreach (var (key, value) in Segments(connectionString))
        {
            if (!key.Equals("forcePathStyle", StringComparison.OrdinalIgnoreCase)
                && !key.Equals("anonymous", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            if (value.Length == 0)
            {
                throw new FormatException(BlankBooleanMessage(key));
            }
        }
    }

    private static IEnumerable<(string Key, string Value)> Segments(string connectionString)
    {
        var index = 0;
        while (index < connectionString.Length)
        {
            var keyStart = index;
            while (index < connectionString.Length && connectionString[index] != '=')
            {
                index++;
            }

            if (index >= connectionString.Length)
            {
                yield break;
            }

            var key = connectionString[keyStart..index].Trim();
            index++;
            if (index < connectionString.Length && connectionString[index] == '"')
            {
                index++;
                var valueStart = index;
                while (index < connectionString.Length && connectionString[index] != '"')
                {
                    index++;
                }

                var quoted = connectionString[valueStart..index];
                if (index < connectionString.Length && connectionString[index] == '"')
                {
                    index++;
                }

                yield return (key, quoted);
            }
            else
            {
                var valueStart = index;
                while (index < connectionString.Length && connectionString[index] != ';')
                {
                    index++;
                }

                yield return (key, connectionString[valueStart..index]);
            }

            if (index < connectionString.Length && connectionString[index] == ';')
            {
                index++;
            }
        }
    }

    private static string SafeServiceUrl(Uri? serviceUrl)
    {
        if (serviceUrl is null)
        {
            return "";
        }

        var stripped = new UriBuilder(serviceUrl) { UserName = "", Password = "", Query = "", Fragment = "" }.Uri;
        var text = stripped.ToString();
        return text.EndsWith('/') ? text[..^1] : text;
    }
}