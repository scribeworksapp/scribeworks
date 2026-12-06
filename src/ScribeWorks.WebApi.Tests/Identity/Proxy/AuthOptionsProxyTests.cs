using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy;

// C7 in proxy token mode: mode "proxy", the proxy's name and sign-out URL, and no refusal on a request nobody refused.
[TestFixture]
public class AuthOptionsProxyTests : ProxyApiFixture
{
    protected override ProxySignInMode ProxyMode => ProxySignInMode.Token;

    protected override Dictionary<string, string?> MoreConfig => new()
    {
        [ProxySignInSettings.NAME_KEY] = "Acme sign-in",
        [ProxySignInSettings.SIGN_OUT_URL_KEY] = "https://login.acme.example/logout",
    };

    [Test]
    public async Task AuthOptions_WhenProxyMode_ShouldMatchProxyGolden()
    {
        // A request that carries an identity is signed in, so nothing is refused (an anonymous one is refused no_identity).
        using var client = ProxyClient("someone@example.test");

        var body = JsonNode.Parse(await client.GetStringAsync("/api/auth/options"));

        ContractShape.AssertMatches(body, "identity/auth-options-proxy.json");
        body!["google"]!.GetValue<bool>().ShouldBeFalse();
        body["mode"]!.GetValue<string>().ShouldBe("proxy");
        body["proxy"]!["name"]!.GetValue<string>().ShouldBe("Acme sign-in");
        body["proxy"]!["signOutUrl"]!.GetValue<string>().ShouldBe("https://login.acme.example/logout");
        body["proxy"]!["refused"].ShouldBeNull();
    }
}
