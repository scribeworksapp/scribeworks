using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Accounts.Invites;

namespace ScribeWorks.WebApi.Tests.Auth;

// Sets invites up through the admin endpoint (C2), for every wave-1 server test.
public static class InviteHelpers
{
    private const string INVITE_PATH = InviteLinks.INVITE_PATH;

    // POST /api/admin/invites as this admin client; returns the response body ({ links, skipped }).
    public static async Task<JsonNode> CreateInviteAsync(HttpClient adminClient, string[] emails, string role)
    {
        using var response = await adminClient.PostAsJsonAsync("/api/admin/invites", new { emails, role });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }

    // The token at the end of a link's url.
    public static string TokenOf(JsonNode link)
    {
        var url = link["url"]!.GetValue<string>();
        return url[(url.LastIndexOf(INVITE_PATH, StringComparison.Ordinal) + INVITE_PATH.Length)..];
    }
}
