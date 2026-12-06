using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.SignIn;

// GET /api/admin/sign-in in proxy token mode (C8).
[TestFixture]
public class SignInSettingsTokenTests : ProxyApiFixture
{
    protected override ProxySignInMode ProxyMode => ProxySignInMode.Token;

    protected override Dictionary<string, string?> MoreConfig => new()
    {
        [ProxySignInSettings.NAME_KEY] = "Acme sign-in",
        [ProxySignInSettings.AUDIENCE_KEY] = "scribeworks-prod",
        [ProxySignInSettings.SIGN_OUT_URL_KEY] = "https://login.example.com/logout",
        ["SCRIBEWORKS_TRUSTED_PROXIES"] = "10.0.4.0/24,127.0.0.1",
    };

    [Test]
    public async Task SignInSettings_InTokenMode_ShouldListTokenRows()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in");

        ContractShape.AssertMatches(body, "identity/sign-in-settings.json");
        body!["mode"]!.GetValue<string>().ShouldBe("proxy_token");
        body["google"].ShouldBeNull();
        var rows = body["proxy"]!["rows"]!.AsArray().Select(row => (row!["label"]!.GetValue<string>(), row["value"]!.GetValue<string>(), row["setting"]!.GetValue<string>())).ToList();
        rows.ShouldBe(
        [
            ("Name shown to people", "Acme sign-in", "SCRIBEWORKS_AUTH_PROXY_NAME"),
            ("Token header", PROXY_TOKEN_HEADER, "SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER"),
            ("Issuer", PROXY_ISSUER, "SCRIBEWORKS_AUTH_PROXY_TOKEN_ISSUER"),
            ("Audience", "scribeworks-prod", "SCRIBEWORKS_AUTH_PROXY_TOKEN_AUDIENCE"),
            ("Email / name claims", "email · name", "SCRIBEWORKS_AUTH_PROXY_EMAIL_CLAIM"),
            ("Trusted proxies", "10.0.4.0/24, 127.0.0.1", "SCRIBEWORKS_TRUSTED_PROXIES"),
            ("Sign-out page", "https://login.example.com/logout", "SCRIBEWORKS_AUTH_PROXY_SIGN_OUT_URL"),
        ]);
        body["proxy"]!["newPeople"]!.GetValue<string>().ShouldBe("Approved on first visit");
        body["modes"]!.AsArray().Where(mode => mode!["inUse"]!.GetValue<bool>()).Select(mode => mode!["id"]!.GetValue<string>()).ShouldBe(["proxy_token"]);
    }

    [Test]
    public async Task SignInSettings_ShouldListPassThroughPaths()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in");

        var listed = body!["passThrough"]!.AsArray().Select(entry => (entry!["path"]!.GetValue<string>(), entry["why"]!.GetValue<string>()));
        listed.ShouldBe(ProxyPassThroughPaths.All.Select(entry => (entry.Path, entry.Why)));
    }

    [Test]
    public async Task SignInSettings_FirstAdmin_ShouldSayDoneWhenAnAdminExists()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in");

        body!["firstAdmin"]!["email"]!.GetValue<string>().ShouldBe(ADMIN_EMAIL);
        body["firstAdmin"]!["label"]!.GetValue<string>().ShouldBe($"{ADMIN_EMAIL} (done)");
    }
}
