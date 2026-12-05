using System.Net;
using System.Net.Http.Json;
using System.Web;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.DeviceSessions;

[TestFixture]
public class CodesTests : DeviceSignInFixture
{
    [Test]
    public async Task Codes_WhenPendingSignedIn_ShouldMint()
    {
        using var pending = ClientFor(await TestUsers.PendingAsync("pending-phone@example.test"));
        var (_, challenge) = NewPkce();

        var response = await PostMint(pending, challenge);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyOf(response);
        ContractShape.AssertMatches(body, "device-sign-in/code-response.json");
        var url = new Uri(body["openAppUrl"]!.GetValue<string>());
        url.Scheme.ShouldBe("scribeworks");
        url.Host.ShouldBe("signed-in");
        var query = HttpUtility.ParseQueryString(url.Query);
        query["code"].ShouldNotBeNullOrEmpty();
        query["state"].ShouldBe(STATE);
        query["iss"].ShouldBe(Factory.Server.BaseAddress.GetLeftPart(UriPartial.Authority));
    }

    [Test]
    public async Task Codes_WhenAnonymous_ShouldReturn401()
    {
        var response = await PostMint(AnonymousClient, NewPkce().Challenge);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Codes_WhenChallengeMissing_ShouldReturnInvalidRequest()
    {
        var response = await Client.PostAsJsonAsync("/api/auth/device-sessions/codes", new { state = STATE, deviceName = "Pixel 9" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("invalid_request");
    }

    [TestCase("short")]
    [TestCase("not base64url !!not base64url !!not base64url !!!!")]
    public async Task Codes_WhenChallengeMalformed_ShouldReturnInvalidRequest(string challenge)
    {
        var response = await PostMint(Client, challenge);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("invalid_request");
    }

    [Test]
    public async Task Codes_WhenDeviceNameBlankOrTooLong_ShouldReturnInvalidRequest()
    {
        var (_, challenge) = NewPkce();

        foreach (var name in new[] { "  ", new string('x', 81) })
        {
            var response = await PostMint(Client, challenge, name);

            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await ErrorOf(response)).ShouldBe("invalid_request");
        }
    }
}
