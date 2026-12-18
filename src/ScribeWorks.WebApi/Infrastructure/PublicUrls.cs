using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.DeviceSessions;

namespace ScribeWorks.WebApi.Infrastructure;

// The absolute URLs ScribeWorks hands out: the MCP endpoint, the OAuth metadata and links to recordings. It is the one
// place {public} is worked out: SCRIBEWORKS_PUBLIC_URL, or the current request's origin when that is not set. Production
// must set SCRIBEWORKS_PUBLIC_URL, because the issuer and the resource otherwise follow the Host header.
// Settings › Agents can copy a different address (SCRIBEWORKS_MCP_URL). That does not move the endpoint or the resource.
public interface IPublicUrls
{
    // The origin people and agents reach ScribeWorks at, with no trailing slash, such as https://scribe.example.com.
    string Base { get; }

    // {Base}/mcp, the MCP endpoint and the one OAuth resource.
    string Mcp { get; }

    // The address Settings › Agents copies. SCRIBEWORKS_MCP_URL when set, otherwise Mcp.
    string AdvertisedMcp { get; }
}

// AG0009 asks for fields rather than the whole accessor, but the accessor is how a service reaches the current request.
#pragma warning disable AG0009
[RegisterPerRequest(For = typeof(IPublicUrls))]
public sealed class PublicUrls(IConfiguration configuration, IHttpContextAccessor http) : IPublicUrls
{
    // Optional. The address Settings › Agents copies when agents reach MCP somewhere other than {public URL}/mcp.
    public const string MCP_URL_SETTING = "SCRIBEWORKS_MCP_URL";

    public string Base => FromSetting() ?? FromRequest();

    public string Mcp => $"{Base}/mcp";

    public string AdvertisedMcp => Advertised(configuration[MCP_URL_SETTING]) ?? Mcp;

    // Blank is unset. A path is kept, because a gateway address is not an origin. A user name is refused without
    // echoing it. A query or fragment is refused rather than dropped, so the page cannot show a different address
    // from the one that was set. Program.cs calls this before the migrations, so a bad value stops startup.
    public static string? Advertised(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }
        var text = value.Trim();
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
            || string.IsNullOrEmpty(uri.Host))
        {
            throw new InvalidOperationException($"{MCP_URL_SETTING} must be an absolute http or https URL, not '{value}'.");
        }
        if (uri.UserInfo.Length > 0)
        {
            throw new InvalidOperationException($"{MCP_URL_SETTING} must not contain a user name or password.");
        }
        if (uri.Query.Length > 0 || uri.Fragment.Length > 0)
        {
            throw new InvalidOperationException($"{MCP_URL_SETTING} must not contain a query or fragment, not '{value}'.");
        }
        return uri.GetLeftPart(UriPartial.Path).TrimEnd('/');
    }

    private string? FromSetting()
        => configuration[DeviceSignIn.PUBLIC_URL_SETTING] is { Length: > 0 } setting ? setting.TrimEnd('/') : null;

    private string FromRequest()
    {
        var request = http.HttpContext?.Request
            ?? throw new InvalidOperationException($"{DeviceSignIn.PUBLIC_URL_SETTING} is not set, and there is no request to take the origin from.");
        return $"{request.Scheme}://{request.Host}";
    }
}
