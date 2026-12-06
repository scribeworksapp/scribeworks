namespace ScribeWorks.WebApi.Features.Agents.OAuth.Authorize;

// Where the server will send the browser after the answer, as the consent screen names it. ClientName is whatever the client
// chose when it registered, so this names the real destination: the host (and port) of a web redirect, such as
// localhost:33418, or an app's own scheme, such as cursor://anysphere.cursor-mcp.
public static class ReturnsToLabel
{
    public static string Of(string redirectUri)
    {
        var uri = new Uri(redirectUri, UriKind.Absolute);
        if (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp)
        {
            // The host as the browser will look it up: punycode, never Unicode that could pass for another host.
            var host = uri.HostNameType == UriHostNameType.IPv6 ? uri.Host : uri.IdnHost;
            return uri.IsDefaultPort ? host : $"{host}:{uri.Port}";
        }
        return uri.Host.Length > 0 ? $"{uri.Scheme}://{uri.Host}" : $"{uri.Scheme}:";
    }
}
