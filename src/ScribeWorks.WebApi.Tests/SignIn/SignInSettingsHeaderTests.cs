using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.SignIn;

// GET /api/admin/sign-in in plain-header mode, with approval required (C8).
[TestFixture]
public class SignInSettingsHeaderTests : ProxyApiFixture
{
    protected override Dictionary<string, string?> MoreConfig => new()
    {
        [ProxySignInSettings.NAME_HEADER_KEY] = "X-Auth-Request-User",
        [ProxySignInSettings.REQUIRE_APPROVAL_KEY] = "true",
    };

    [Test]
    public async Task SignInSettings_InHeaderMode_ShouldListHeaderRows()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in");

        ContractShape.AssertMatches(body, "identity/sign-in-settings.json");
        body!["mode"]!.GetValue<string>().ShouldBe("proxy_header");
        var rows = body["proxy"]!["rows"]!.AsArray().Select(row => (row!["label"]!.GetValue<string>(), row["value"]!.GetValue<string>())).ToList();
        rows.ShouldBe(
        [
            ("Name shown to people", "Company sign-in"),
            ("Email header", PROXY_EMAIL_HEADER),
            ("Name header", "X-Auth-Request-User"),
            ("Trusted proxies", "Not set"),
            ("Sign-out page", "Not set"),
        ]);
        body["proxy"]!["newPeople"]!.GetValue<string>().ShouldBe("Wait for an admin to approve them");
    }
}
