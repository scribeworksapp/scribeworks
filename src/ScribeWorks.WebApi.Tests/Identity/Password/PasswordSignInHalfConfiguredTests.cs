using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Infrastructure.Identity.Password;

namespace ScribeWorks.WebApi.Tests.Identity.Password;

// Only the email set: a warning, and password sign-in stays off.
[TestFixture]
public class PasswordSignInHalfConfiguredTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [TestAccountSettings.EMAIL_KEY] = "app.review@example.test",
    };

    [Test]
    public async Task SignIn_WhenOnlyEmailSet_ShouldStayOffAndCreateNobody()
    {
        var options = JsonNode.Parse(await AnonymousClient.GetStringAsync("/api/auth/options"));
        options!["password"]!.GetValue<bool>().ShouldBeFalse();

        using var response = await AnonymousClient.PostAsJsonAsync("/api/auth/password", new { email = "app.review@example.test", password = "", returnTo = "/" });

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        var people = JsonNode.Parse(await Client.GetStringAsync("/api/admin/people"))!["people"]!.AsArray();
        people.ShouldNotContain(p => p!["email"]!.GetValue<string>() == "app.review@example.test");
    }
}
