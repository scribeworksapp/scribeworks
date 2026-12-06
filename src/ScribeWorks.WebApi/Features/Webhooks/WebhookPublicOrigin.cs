using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.DeviceSessions;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Where ScribeWorks says it lives: SCRIBEWORKS_PUBLIC_URL when it is set, else the request's own origin. Behind a proxy the
// admin sets the setting; forwarded headers are not read.
public interface IWebhookPublicOrigin
{
    // "https://scribe.example.com", with no trailing slash.
    string Origin { get; }

    // "scribe.example.com", with the port when it isn't the default.
    string Host { get; }
}

// AG0009 asks for fields rather than the whole accessor, but the accessor is how a service reaches the request.
#pragma warning disable AG0009
[RegisterPerRequest(For = typeof(IWebhookPublicOrigin))]
public class WebhookPublicOrigin(IConfiguration configuration, IHttpContextAccessor http) : IWebhookPublicOrigin
{
    public string Origin => (Configured() ?? RequestOrigin()).TrimEnd('/');

    public string Host => Uri.TryCreate(Origin, UriKind.Absolute, out var uri) ? uri.Authority : Origin;

    private string? Configured()
    {
        var setting = configuration[DeviceSignIn.PUBLIC_URL_SETTING];
        return string.IsNullOrWhiteSpace(setting) ? null : setting.Trim();
    }

    private string RequestOrigin()
    {
        var request = http.HttpContext?.Request ?? throw new InvalidOperationException("There is no request to take an origin from.");
        return $"{request.Scheme}://{request.Host}";
    }
}
