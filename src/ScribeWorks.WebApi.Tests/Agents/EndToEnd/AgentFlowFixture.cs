using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.WebUtilities;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Agents.EndToEnd;

// An agent's whole life against one host, through HTTP only: it knows the /mcp URL and nothing else. Browser() is the person's
// browser (no redirects followed), Anonymous() is the agent's own client, and Mcp(token) speaks MCP with a bearer token.
public abstract class AgentFlowFixture : RecordingsFixture
{
    protected const string PUBLIC = "http://localhost";
    protected const string CLAUDE_REDIRECT = "http://localhost:33418/callback";
    protected const string VERIFIER = "an-end-to-end-verifier-of-at-least-43-characters-0123456789";
    protected const string NO_RECORDING = "No recording with that id.";
    protected const string INITIALIZE = """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""";

    private const string CONSENT_PATH = "/oauth/consent?request=";

    protected static string Challenge => WebEncoders.Base64UrlEncode(SHA256.HashData(Encoding.ASCII.GetBytes(VERIFIER)));

    // Every test starts in a fresh rate-limit window of the shared host.
    [SetUp]
    public void NextWindow() => Clock.Advance(TimeSpan.FromMinutes(1));

    protected HttpClient Browser(string? email = null)
    {
        var client = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        if (email != null)
        {
            client.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, email);
        }
        return client;
    }

    protected HttpClient Anonymous() => Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    // Steps 2 and 3: registers a client over the wire and starts authorization. Returns the client id and the consent request id.
    protected async Task<(string ClientId, string RequestId)> RegisterAndAuthorizeAsync(string scope = "read rename", string name = "Claude")
    {
        using var agent = Anonymous();
        var registered = await agent.PostAsJsonAsync("/oauth/register", new { client_name = name, redirect_uris = new[] { CLAUDE_REDIRECT }, client_uri = "https://claude.ai" });
        registered.StatusCode.ShouldBe(HttpStatusCode.Created, await registered.Content.ReadAsStringAsync());
        var clientId = (await Json(registered))["client_id"]!.GetValue<string>();

        var query = new Dictionary<string, string?>
        {
            ["response_type"] = "code",
            ["client_id"] = clientId,
            ["redirect_uri"] = CLAUDE_REDIRECT,
            ["code_challenge"] = Challenge,
            ["code_challenge_method"] = "S256",
            ["state"] = "xyz",
            ["scope"] = scope,
            ["resource"] = $"{PUBLIC}/mcp",
        };
        using var browser = Browser();
        var authorize = await browser.GetAsync(QueryHelpers.AddQueryString("/oauth/authorize", query));
        authorize.StatusCode.ShouldBe(HttpStatusCode.Redirect);
        var location = authorize.Headers.Location!.OriginalString;
        location.ShouldStartWith(CONSENT_PATH);
        return (clientId, Uri.UnescapeDataString(location[CONSENT_PATH.Length..]));
    }

    // Steps 4 and 5 for an approved person: Allow with or without Rename, then the code for tokens.
    protected async Task<AgentTokens> ConnectAsync(string email, bool rename = true, string name = "Claude")
    {
        await TestUsers.ApprovedAsync(email);
        var (clientId, requestId) = await RegisterAndAuthorizeAsync(rename ? "read rename" : "read", name);
        using var browser = Browser(email);
        var allow = await browser.PostAsJsonAsync($"/api/oauth/consent/{Uri.EscapeDataString(requestId)}", new { allow = true, rename });
        allow.StatusCode.ShouldBe(HttpStatusCode.OK, await allow.Content.ReadAsStringAsync());
        var redirectUrl = (await Json(allow))["redirectUrl"]!.GetValue<string>();
        redirectUrl.ShouldStartWith(CLAUDE_REDIRECT);
        var code = ParamOf(redirectUrl, "code");
        code.ShouldNotBeEmpty();
        ParamOf(redirectUrl, "state").ShouldBe("xyz");
        return await RedeemAsync(clientId, code);
    }

    protected async Task<AgentTokens> RedeemAsync(string clientId, string code)
    {
        using var agent = Anonymous();
        var token = await agent.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["code"] = code,
            ["client_id"] = clientId,
            ["redirect_uri"] = CLAUDE_REDIRECT,
            ["code_verifier"] = VERIFIER,
            ["resource"] = $"{PUBLIC}/mcp",
        }));
        return Tokens(clientId, await token.Content.ReadAsStringAsync(), token.StatusCode);
    }

    protected async Task<AgentTokens> RefreshAsync(AgentTokens tokens)
    {
        using var agent = Anonymous();
        var refreshed = await agent.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["refresh_token"] = tokens.Refresh,
            ["client_id"] = tokens.ClientId,
        }));
        return Tokens(tokens.ClientId, await refreshed.Content.ReadAsStringAsync(), refreshed.StatusCode);
    }

    // An MCP client that has initialised with this bearer token.
    protected async Task<McpClient> McpAsync(string accessToken)
    {
        var transport = new HttpClientTransport(
            new HttpClientTransportOptions
            {
                Endpoint = new Uri($"{PUBLIC}/mcp"),
                AdditionalHeaders = new Dictionary<string, string> { ["Authorization"] = $"Bearer {accessToken}" },
            },
            Factory.CreateClient(),
            ownsHttpClient: true);
        return await McpClient.CreateAsync(transport);
    }

    // The status of a raw MCP initialize (null token: none sent), and the response's headers and body.
    protected async Task<(HttpStatusCode Status, string WwwAuthenticate, JsonNode? Body)> InitializeAsync(string? accessToken)
    {
        using var agent = Anonymous();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp") { Content = new StringContent(INITIALIZE, Encoding.UTF8, "application/json") };
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Accept.ParseAdd("text/event-stream");
        if (accessToken != null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        }
        using var response = await agent.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        JsonNode? body = null;
        if (text.StartsWith('{'))
        {
            body = JsonNode.Parse(text);
        }
        return (response.StatusCode, response.Headers.WwwAuthenticate.ToString(), body);
    }

    protected static async Task<(bool IsError, JsonElement Json)> CallAsync(McpClient mcp, string name, object? args = null)
    {
        var arguments = args == null
            ? new Dictionary<string, object?>()
            : JsonSerializer.SerializeToElement(args, new JsonSerializerOptions(JsonSerializerDefaults.Web)).EnumerateObject().ToDictionary(p => p.Name, p => (object?)p.Value);
        var result = await mcp.CallToolAsync(name, arguments);
        var text = string.Concat(result.Content.OfType<TextContentBlock>().Select(block => block.Text));
        if (result.IsError == true)
        {
            return (true, JsonSerializer.SerializeToElement(text));
        }
        return (false, result.StructuredContent is { } structured ? structured : JsonDocument.Parse(text).RootElement.Clone());
    }

    protected static Task<Guid> UploadAsync(HttpClient person, string title, IReadOnlyList<SegmentInput> segments) => AgentTestRecordings.UploadAsync(person, title, segments);

    protected static SegmentInput Line(double startSeconds, string text)
        => new((int)(startSeconds * 1000), (int)(startSeconds * 1000) + 1000, text);

    protected static async Task<JsonNode> Json(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    protected static string ParamOf(string url, string name)
        => QueryHelpers.ParseQuery(new Uri(url).Query).TryGetValue(name, out var value) ? value.ToString() : "";

    private static AgentTokens Tokens(string clientId, string body, HttpStatusCode status)
    {
        status.ShouldBe(HttpStatusCode.OK, body);
        var json = JsonNode.Parse(body)!;
        json["token_type"]!.GetValue<string>().ShouldBe("Bearer");
        return new AgentTokens(clientId, json["access_token"]!.GetValue<string>(), json["refresh_token"]!.GetValue<string>(), json["scope"]!.GetValue<string>());
    }
}
