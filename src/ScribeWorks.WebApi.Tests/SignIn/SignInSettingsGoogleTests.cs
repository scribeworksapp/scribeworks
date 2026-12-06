using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.SignIn;

// GET /api/admin/sign-in in Google mode (C8), and the check when there is no proxy.
[TestFixture]
public class SignInSettingsGoogleTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        ["SCRIBEWORKS_GOOGLE_CLIENT_ID"] = "client-id-123.apps.example.com",
        ["SCRIBEWORKS_GOOGLE_CLIENT_SECRET"] = "very-secret-value",
        ["SCRIBEWORKS_ALLOWED_DOMAINS"] = "acme.example",
    };

    [Test]
    public async Task SignInSettings_InGoogleMode_ShouldShowClientIdNotSecret()
    {
        using var response = await Client.GetAsync("/api/admin/sign-in");
        var text = await response.Content.ReadAsStringAsync();
        var body = JsonNode.Parse(text);

        body!["mode"]!.GetValue<string>().ShouldBe("google");
        body["proxy"].ShouldBeNull();
        body["google"]!["clientId"]!.GetValue<string>().ShouldBe("client-id-123.apps.example.com");
        body["google"]!["allowedDomains"]!.AsArray().Select(domain => domain!.GetValue<string>()).ShouldBe(["acme.example"]);
        text.ShouldNotContain("very-secret-value");
    }

    [Test]
    public async Task SignInCheck_WhenModeGoogle_ShouldSayNoProxy()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in/check");

        body!["checks"]!.AsArray().ShouldBeEmpty();
        body["problem"]!["title"]!.GetValue<string>().ShouldBe("This server doesn't use an identity proxy.");
    }
}
