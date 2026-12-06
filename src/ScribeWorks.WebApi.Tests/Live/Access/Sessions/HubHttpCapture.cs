using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Wraps the test host handler so a long-polling poll rejected after session end keeps its 401 body (the client drops it).
public sealed class HubHttpCapture : DelegatingHandler
{
    public HttpResponseMessage? UnauthorizedHubPoll { get; private set; }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var response = await base.SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.Unauthorized
            && request.Method == HttpMethod.Get
            && request.RequestUri is { } uri
            && uri.AbsolutePath.EndsWith("/hubs/live", StringComparison.OrdinalIgnoreCase)
            && uri.Query.Contains("id=", StringComparison.Ordinal))
        {
            UnauthorizedHubPoll = response;
        }
        return response;
    }

    public static async Task<string> ErrorOf(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>();
}