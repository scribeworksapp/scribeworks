using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.Setup;

// The three admin routes of K6, called with a given client. The prefix is "/api" for the web and "/api/app" for the phone.
public static class SetupRoutes
{
    public static async Task<JsonNode> SetupAsync(HttpClient client, string prefix = "/api")
        => (await client.GetFromJsonAsync<JsonNode>($"{prefix}/admin/setup"))!;

    public static Task<HttpResponseMessage> GetSignUpAsync(HttpClient client, string prefix = "/api")
        => client.GetAsync($"{prefix}/admin/sign-up");

    public static Task<HttpResponseMessage> PutSignUpAsync(HttpClient client, string mode, string[] domains, string prefix = "/api")
        => client.PutAsJsonAsync($"{prefix}/admin/sign-up", new { mode, allowedDomains = domains });

    public static Task<HttpResponseMessage> QuickSetupAsync(HttpClient client, string? kind, string? apiKey, string? baseUrl, string prefix = "/api")
        => client.PostAsJsonAsync($"{prefix}/settings/ai/quick-setup", new { kind, apiKey, baseUrl, denyDataCollection = true });

    public static async Task<JsonNode> BodyAsync(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;
}
