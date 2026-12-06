using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests.Agents.OAuth.Authorize;

// The browser leg of the flow against the real host: a registered client, GET /oauth/authorize, then the consent API. What
// Allow granted is read back with the helpers, never from the database.
public abstract class OAuthFlowFixture : ApiTestFixture
{
    protected const string REDIRECT = "https://claude.ai/oauth/callback";
    protected const string VERIFIER = "a-verifier-of-at-least-43-characters-0123456789abcdef";
    protected const string CLIENT_NAME = "Claude";
    protected const string CLIENT_SITE = "claude.ai";

    protected static string Challenge => Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(VERIFIER)));

    // A client that does not follow redirects, signed in as the person, or signed out when there is no email.
    protected HttpClient Browser(string? email = null)
    {
        var client = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        if (email != null)
        {
            client.DefaultRequestHeaders.Add(TestAuthHandler.HEADER, email);
        }
        return client;
    }

    protected Task<OAuthClient> RegisterClientAsync(string name = CLIENT_NAME, string site = CLIENT_SITE, string? redirect = null)
        => UseAsync<IOAuthClients, OAuthClient>(clients => clients.RegisterAsync(new ClientRegistration(name, $"https://{site}", [redirect ?? REDIRECT])));

    protected static string AuthorizeUrl(string clientId, string? scope = null, string? resource = null, string? state = "xyz", string redirect = REDIRECT)
    {
        var query = new Dictionary<string, string?>
        {
            ["response_type"] = "code",
            ["client_id"] = clientId,
            ["redirect_uri"] = redirect,
            ["code_challenge"] = Challenge,
            ["code_challenge_method"] = "S256",
            ["state"] = state,
            ["scope"] = scope,
            ["resource"] = resource,
        };
        return QueryHelpers.AddQueryString("/oauth/authorize", query.Where(p => p.Value != null));
    }

    // Authorizes and returns the request id the consent page was sent to.
    protected async Task<string> AuthorizeAsync(OAuthClient client, string? scope = null)
    {
        using var browser = Browser();
        var response = await browser.GetAsync(AuthorizeUrl(client.ClientId, scope));
        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.Redirect);
        var location = response.Headers.Location!.OriginalString;
        location.ShouldStartWith("/oauth/consent?request=");
        return Uri.UnescapeDataString(location["/oauth/consent?request=".Length..]);
    }

    protected static async Task<JsonNode> JsonOf(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    protected static string ParamOf(string redirectUrl, string name)
        => QueryHelpers.ParseQuery(new Uri(redirectUrl).Query).TryGetValue(name, out var value) ? value.ToString() : "";

    protected Task<string> AllowedAsync(string email) => TestUsers.ApprovedAsync(email);

    protected async Task SwitchAsync(bool on) => await UseAsync<IAgentAccessSwitch>(s => s.SetAsync(on));

    protected Task<TResult> UseAsync<TService, TResult>(Func<TService, Task<TResult>> action) where TService : notnull
        => AgentConnectionsHelper.InScopeAsync(this, services => action(services.GetRequiredService<TService>()));

    protected Task UseAsync<TService>(Func<TService, Task> action) where TService : notnull
        => UseAsync<TService, bool>(async service =>
        {
            await action(service);
            return true;
        });

    private static string Base64Url(byte[] bytes) => WebEncoders.Base64UrlEncode(bytes);
}
