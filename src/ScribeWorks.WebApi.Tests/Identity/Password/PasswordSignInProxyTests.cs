using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Infrastructure.Identity.Password;
using ScribeWorks.WebApi.Tests.Dtos;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Identity.Password;

// Behind a sign-in proxy the proxy says who everyone is, so the review account stays off even with both settings: the
// options don't offer it, its password is refused, and no review person is created.
[TestFixture]
public class PasswordSignInProxyTests : ProxyApiFixture
{
    private const string REVIEW_EMAIL = "app.review@example.test";
    private const string REVIEW_PASSWORD = "correct horse battery staple";

    protected override Dictionary<string, string?> MoreConfig => new()
    {
        [TestAccountSettings.EMAIL_KEY] = REVIEW_EMAIL,
        [TestAccountSettings.PASSWORD_KEY] = REVIEW_PASSWORD,
    };

    [Test]
    public async Task SignIn_WhenProxyOn_ShouldStayOff()
    {
        using var client = ProxyClient("someone@example.test");

        var options = JsonNode.Parse(await client.GetStringAsync("/api/auth/options"));
        using var response = await client.PostAsJsonAsync("/api/auth/password", new { email = REVIEW_EMAIL, password = REVIEW_PASSWORD, returnTo = "/" });

        options!["password"]!.GetValue<bool>().ShouldBeFalse();
        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe(PasswordSignIn.REFUSED);
        var people = JsonNode.Parse(await Client.GetStringAsync("/api/admin/people"))!["people"]!.AsArray();
        people.ShouldNotContain(p => p!["email"]!.GetValue<string>() == REVIEW_EMAIL);
    }
}
