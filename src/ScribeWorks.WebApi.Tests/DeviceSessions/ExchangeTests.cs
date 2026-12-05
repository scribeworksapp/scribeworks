using System.Net;
using System.Text.RegularExpressions;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.DeviceSessions;

[TestFixture]
public class ExchangeTests : DeviceSignInFixture
{
    [Test]
    public async Task Exchange_WhenVerifierMatches_ShouldReturn201WithSecret()
    {
        var (verifier, challenge) = NewPkce();
        var code = await MintCodeAsync(Client, challenge);

        var response = await PostExchange(AnonymousClient, code, verifier);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        response.Headers.CacheControl!.NoStore.ShouldBeTrue();
        var body = await BodyOf(response);
        ContractShape.AssertMatches(body, "device-sign-in/exchange-response.json");
        SecretOf(body).ShouldMatch(@"^swd_[A-Za-z0-9_-]{43}$");
        body["session"]!["deviceName"]!.GetValue<string>().ShouldBe("Pixel 9");
        body["session"]!["current"]!.GetValue<bool>().ShouldBeTrue();
        body["me"]!["email"]!.GetValue<string>().ShouldBe(ADMIN_EMAIL);
    }

    [Test]
    public async Task Exchange_WhenVerifierWrong_ShouldReturnSignInExpired()
    {
        var (_, challenge) = NewPkce();
        var code = await MintCodeAsync(Client, challenge);

        var response = await PostExchange(AnonymousClient, code, NewPkce().Verifier);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("sign_in_expired");
    }

    [Test]
    public async Task Exchange_WhenCodeReused_ShouldReturnSignInExpired()
    {
        var (verifier, challenge) = NewPkce();
        var code = await MintCodeAsync(Client, challenge);
        (await PostExchange(AnonymousClient, code, verifier)).StatusCode.ShouldBe(HttpStatusCode.Created);

        var again = await PostExchange(AnonymousClient, code, verifier);

        again.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(again)).ShouldBe("sign_in_expired");
    }

    [Test]
    public async Task Exchange_WhenExpired_ShouldReturnSignInExpired()
    {
        var (verifier, challenge) = NewPkce();
        var code = await MintCodeAsync(Client, challenge);
        Clock.Advance(TimeSpan.FromMinutes(5) + TimeSpan.FromSeconds(1));

        var response = await PostExchange(AnonymousClient, code, verifier);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("sign_in_expired");
    }

    [Test]
    public async Task Exchange_WhenCodeMissing_ShouldReturnSignInExpired()
    {
        var response = await PostExchange(AnonymousClient, null, NewPkce().Verifier);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ErrorOf(response)).ShouldBe("sign_in_expired");
    }
}
