using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Identity.PhonePath;

// C6 with proxy sign-in on: proxy identity and cookies are ignored on /api/app/, only the phone's key counts.
[TestFixture]
public class AppPathProxyTests : ProxyApiFixture
{
    [Test]
    public async Task AppPath_WhenProxyModeOn_ShouldIgnoreProxyIdentity()
    {
        using var asProxyPerson = ProxyClient("someone-else@example.test");

        var withoutKey = await asProxyPerson.GetAsync("/api/app/me");
        withoutKey.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        ((await withoutKey.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>()).ShouldBe("not_signed_in");

        var secret = await SignInPhoneAsAdminAsync();
        asProxyPerson.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        var withKey = await asProxyPerson.GetFromJsonAsync<JsonNode>("/api/app/me");

        withKey!["email"]!.GetValue<string>().ShouldBe(ADMIN_EMAIL);
    }

    private async Task<string> SignInPhoneAsAdminAsync()
    {
        var verifier = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var challenge = Convert.ToBase64String(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.ASCII.GetBytes(verifier))).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var minted = await Client.PostAsJsonAsync("/api/auth/device-sessions/codes", new { challenge, state = "Zm9vYmFyYmF6cXV4", deviceName = "Pixel 9" });
        minted.StatusCode.ShouldBe(HttpStatusCode.OK);
        var url = new Uri((await minted.Content.ReadFromJsonAsync<JsonNode>())!["openAppUrl"]!.GetValue<string>());
        var code = System.Web.HttpUtility.ParseQueryString(url.Query)["code"];
        var exchange = await AnonymousClient.PostAsJsonAsync("/api/app/auth/device-sessions/exchange", new { code, verifier });
        exchange.StatusCode.ShouldBe(HttpStatusCode.Created);
        return (await exchange.Content.ReadFromJsonAsync<JsonNode>())!["secret"]!.GetValue<string>();
    }
}
