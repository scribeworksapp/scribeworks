using System.Net;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Identity.Google;

// GET /api/auth/options with Google off (this host has no client id) matches the golden's shape and reports false.
[TestFixture]
public class AuthOptionsTests : ApiTestFixture
{
    [Test]
    public async Task Options_WhenNoClientId_ShouldReportGoogleOff()
    {
        using var response = await AnonymousClient.GetAsync("/api/auth/options");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = JsonNode.Parse(await response.Content.ReadAsStringAsync());
        ContractShape.AssertMatches(body, "identity/auth-options.json");
        body!["google"]!.GetValue<bool>().ShouldBeFalse();
        body["signupMode"]!.GetValue<string>().ShouldBe("approval");
        body["allowedDomains"]!.AsArray().ShouldBeEmpty();
        body["mode"]!.GetValue<string>().ShouldBe("off");
    }

    [Test]
    public async Task GoogleStart_WhenNoClientId_ShouldReturn503()
    {
        using var response = await AnonymousClient.GetAsync("/api/auth/google");

        response.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
    }
}
