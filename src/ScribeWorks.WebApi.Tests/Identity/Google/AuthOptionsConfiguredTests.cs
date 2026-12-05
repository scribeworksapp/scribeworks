using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Identity.Google;

[TestFixture]
public class AuthOptionsConfiguredTests : GoogleSignInFixture
{
    [Test]
    public async Task Options_WhenConfigured_ShouldReportGoogleOn()
    {
        var body = JsonNode.Parse(await AnonymousClient.GetStringAsync("/api/auth/options"));

        ContractShape.AssertMatches(body, "identity/auth-options.json");
        body!["google"]!.GetValue<bool>().ShouldBeTrue();
    }
}
