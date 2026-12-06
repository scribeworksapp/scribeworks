using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.DeviceSessions;

namespace ScribeWorks.WebApi.Infrastructure;

// The absolute URLs ScribeWorks hands out: the MCP endpoint, the OAuth metadata and links to recordings. It is the one
// place {public} is worked out: SCRIBEWORKS_PUBLIC_URL, or the current request's origin when that is not set. Production
// must set SCRIBEWORKS_PUBLIC_URL, because the issuer and the resource otherwise follow the Host header.
public interface IPublicUrls
{
    // The origin people and agents reach ScribeWorks at, with no trailing slash, such as https://scribe.example.com.
    string Base { get; }

    // {Base}/mcp, the MCP endpoint and the one OAuth resource.
    string Mcp { get; }
}

// AG0009 asks for fields rather than the whole accessor, but the accessor is how a service reaches the current request.
#pragma warning disable AG0009
[RegisterPerRequest(For = typeof(IPublicUrls))]
public sealed class PublicUrls(IConfiguration configuration, IHttpContextAccessor http) : IPublicUrls
{
    public string Base => FromSetting() ?? FromRequest();

    public string Mcp => $"{Base}/mcp";

    private string? FromSetting()
        => configuration[DeviceSignIn.PUBLIC_URL_SETTING] is { Length: > 0 } setting ? setting.TrimEnd('/') : null;

    private string FromRequest()
    {
        var request = http.HttpContext?.Request
            ?? throw new InvalidOperationException($"{DeviceSignIn.PUBLIC_URL_SETTING} is not set, and there is no request to take the origin from.");
        return $"{request.Scheme}://{request.Host}";
    }
}
