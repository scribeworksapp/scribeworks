using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

namespace ScribeWorks.WebApi.Tests.Agents.OAuth.Token;

// The base for the OAuth wire tests (metadata, registration, token, revoke): an agent's side of the endpoints with no
// cookie, on a server whose {public} URL is set. Codes and connections come from the stores through the real services, never
// through /oauth/authorize, so these tests don't lean on the browser side. Every request here comes from one address, so each
// test starts in a fresh rate-limit window.
public abstract class OAuthWireFixture : ApiTestFixture
{
    protected const string PUBLIC_URL = "https://scribe.example.com";

    protected const string REDIRECT = "https://claude.ai/api/mcp/auth_callback";

    protected const string VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";

    protected const string READ_RENAME = "read rename";

    private const string FORM_URL_ENCODED = "application/x-www-form-urlencoded";

    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig) { ["SCRIBEWORKS_PUBLIC_URL"] = PUBLIC_URL };

    protected static string McpUrl => $"{PUBLIC_URL}/mcp";

    [SetUp]
    public void NextWindow() => Clock.Advance(TimeSpan.FromMinutes(1));

    // Registers a client over the wire and returns its client_id.
    protected async Task<string> RegisterClientAsync(string name = "Claude")
    {
        var response = await AnonymousClient.PostAsJsonAsync("/oauth/register", new { client_name = name, redirect_uris = new[] { REDIRECT }, client_uri = "https://claude.ai" });
        return (await OkBodyAsync(response, HttpStatusCode.Created)).GetProperty("client_id").GetString()!;
    }

    // A code for a new person (so no other connection is replaced, D19), bound to the client, REDIRECT, the challenge of
    // VERIFIER and this server's /mcp, with the connection it was issued for.
    protected Task<(string Code, Guid ConnectionId)> CodeAsync(string clientId, string scope = READ_RENAME, string? email = null)
        => AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            email ??= $"agent-{Guid.NewGuid():N}@example.test";
            await TestUsers.ApprovedAsync(email);
            var user = await services.GetRequiredService<IUserAccounts>().SignInAsync(email, "Agent Owner", null);
            var connection = await services.GetRequiredService<IAgentConnections>().CreateAsync(user.Id, clientId, scope);
            var code = await services.GetRequiredService<IOAuthCodes>()
                .IssueAsync(clientId, user.Id, connection.Id, REDIRECT, Challenge(VERIFIER), scope, services.GetRequiredService<ScribeWorks.WebApi.Infrastructure.IPublicUrls>().Mcp);
            return (code, connection.Id);
        });

    // grant_type=authorization_code with every parameter right for the code; each override replaces one, and a null value
    // drops it.
    protected Task<HttpResponseMessage> RedeemAsync(string clientId, string code, params (string Name, string? Value)[] overrides)
        => PostFormAsync("/oauth/token", Form(RedeemFields(clientId, code), overrides));

    protected Task<HttpResponseMessage> RefreshAsync(string clientId, string refreshToken)
        => PostFormAsync("/oauth/token", Form([("grant_type", "refresh_token"), ("refresh_token", refreshToken), ("client_id", clientId)], []));

    protected Task<HttpResponseMessage> RevokeAsync(string token)
        => PostFormAsync("/oauth/revoke", Form([("token", token)], []));

    protected Task<HttpResponseMessage> PostFormAsync(string path, FormUrlEncodedContent form) => AnonymousClient.PostAsync(path, form);

    // A code redeemed into tokens over the wire.
    protected async Task<(string Access, string Refresh, Guid ConnectionId)> TokensAsync(string clientId, string scope = READ_RENAME, string? email = null)
    {
        var (code, connectionId) = await CodeAsync(clientId, scope, email);
        var body = await OkBodyAsync(await RedeemAsync(clientId, code));
        return (body.GetProperty("access_token").GetString()!, body.GetProperty("refresh_token").GetString()!, connectionId);
    }

    // The status of an MCP initialize with this bearer token: 200 when /mcp takes it, 401 when it doesn't.
    protected async Task<HttpStatusCode> McpStatusAsync(string accessToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp")
        {
            Content = new StringContent(
                """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""",
                Encoding.UTF8,
                "application/json"),
        };
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Accept.ParseAdd("text/event-stream");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        using var response = await AnonymousClient.SendAsync(request);
        return response.StatusCode;
    }

    protected Task<IReadOnlyList<AgentConnectionView>> ConnectionsOfAsync(string email) => AgentConnectionsHelper.ListConnectionsAsync(this, email);

    protected static List<KeyValuePair<string, string>> RedeemFields(string clientId, string code) =>
    [
        KeyValuePair.Create("grant_type", "authorization_code"),
        KeyValuePair.Create("code", code),
        KeyValuePair.Create("client_id", clientId),
        KeyValuePair.Create("redirect_uri", REDIRECT),
        KeyValuePair.Create("code_verifier", VERIFIER),
        KeyValuePair.Create("resource", McpUrl),
    ];

    protected static async Task<JsonElement> OkBodyAsync(HttpResponseMessage response, HttpStatusCode status = HttpStatusCode.OK)
    {
        var text = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(status, text);
        return JsonDocument.Parse(text).RootElement.Clone();
    }

    // The RFC 6749 error code of a refused request, after checking its status and that it explains itself.
    protected static async Task<string> ErrorAsync(HttpResponseMessage response, HttpStatusCode status = HttpStatusCode.BadRequest)
    {
        var text = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(status, text);
        var body = JsonDocument.Parse(text).RootElement;
        body.GetProperty("error_description").GetString().ShouldNotBeNullOrEmpty();
        return body.GetProperty("error").GetString()!;
    }

    protected static string Challenge(string verifier) => Convert.ToBase64String(SHA256.HashData(Encoding.ASCII.GetBytes(verifier))).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static FormUrlEncodedContent Form(IEnumerable<KeyValuePair<string, string>> fields, (string Name, string? Value)[] overrides)
        => Form([.. fields.Select(f => (f.Key, (string?)f.Value))], overrides);

    private static FormUrlEncodedContent Form((string Name, string? Value)[] fields, (string Name, string? Value)[] overrides)
    {
        var form = fields.ToDictionary(f => f.Name, f => f.Value, StringComparer.Ordinal);
        foreach (var (name, value) in overrides)
        {
            form[name] = value;
        }
        var content = new FormUrlEncodedContent(form.Where(f => f.Value != null).Select(f => KeyValuePair.Create(f.Key, f.Value!)));
        content.Headers.ContentType!.MediaType.ShouldBe(FORM_URL_ENCODED);
        return content;
    }
}
