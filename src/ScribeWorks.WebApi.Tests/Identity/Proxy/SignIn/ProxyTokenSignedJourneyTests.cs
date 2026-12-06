using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Dtos;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Token.Reader;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.SignIn;

[TestFixture]
public class ProxyTokenSignedJourneyTests : TokenReaderFixture
{
    [Test]
    public async Task Journey_WhenTokenIsSigned_ShouldIssueSession()
    {
        var email = $"journey-{Guid.NewGuid():N}@example.test";
        var token = Mint(email: email, name: "Journey User");
        using var client = Factory.CreateClient();
        client.DefaultRequestHeaders.Add(PROXY_TOKEN_HEADER, token);

        using var me = await client.GetAsync("/api/me");

        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        me.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal) && !c.StartsWith($"{AuthSetup.SESSION_COOKIE}=;", StringComparison.Ordinal));
        (await me.Content.ReadFromJsonAsync<MeDto>())!.Email.ShouldBe(email);
    }
}