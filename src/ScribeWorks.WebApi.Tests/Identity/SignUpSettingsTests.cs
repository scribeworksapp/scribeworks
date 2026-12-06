using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Accounts.SignUp;

namespace ScribeWorks.WebApi.Tests.Identity;

// C1: the two sign-up settings, read from configuration and shown on GET /api/auth/options.
[TestFixture]
public class SignUpSettingsTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [SignUpSettings.SIGNUP_ENABLED_KEY] = "false",
        [SignUpSettings.ALLOWED_DOMAINS_KEY] = " Acme.Example , Example.ORG,, acme.example ",
    };

    [Test]
    public async Task AuthOptions_WhenSignupDisabled_ShouldSayInviteOnly()
    {
        var body = JsonNode.Parse(await AnonymousClient.GetStringAsync("/api/auth/options"));

        body!["signupMode"]!.GetValue<string>().ShouldBe("invite_only");
    }

    [Test]
    public async Task AuthOptions_WhenDomainsSet_ShouldListThemLowercased()
    {
        var body = JsonNode.Parse(await AnonymousClient.GetStringAsync("/api/auth/options"));

        body!["allowedDomains"]!.AsArray().Select(d => d!.GetValue<string>()).ShouldBe(["acme.example", "example.org"]);
    }

    [Test]
    public async Task People_WhenInviteOnly_ShouldShowTheSettings()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/people");
        body.ShouldNotBeNull();

        body["signup"]!["mode"]!.GetValue<string>().ShouldBe("invite_only");
        body["signup"]!["allowedDomains"]!.AsArray().Count.ShouldBe(2);
    }
}
