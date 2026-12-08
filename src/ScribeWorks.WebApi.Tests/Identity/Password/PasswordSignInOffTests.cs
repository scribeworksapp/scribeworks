using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Infrastructure.Identity.Password;
using ScribeWorks.WebApi.Tests.Dtos;

namespace ScribeWorks.WebApi.Tests.Identity.Password;

// Without both review-account settings there is no password sign-in: the options say so, every attempt is the same 401, and
// no review person is created.
[TestFixture]
public class PasswordSignInOffTests : ApiTestFixture
{
    [Test]
    public async Task SignIn_WhenNotConfigured_ShouldRefuse()
    {
        var options = JsonNode.Parse(await AnonymousClient.GetStringAsync("/api/auth/options"));
        options!["password"]!.GetValue<bool>().ShouldBeFalse();

        using var response = await AnonymousClient.PostAsJsonAsync("/api/auth/password", new { email = "", password = "", returnTo = "/" });

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe(PasswordSignIn.REFUSED);
    }
}
