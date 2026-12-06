using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Serilog;
using Serilog.Events;
using ScribeWorks.WebApi.Tests.Dtos;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.SignIn;

// C9 in header mode with the fake reader (X-Fake-Proxy-Email), approved on first visit (D1). Never X-Test-User on a request
// under test: it outranks the selector.
[TestFixture]
public class ProxySignInTests : ProxyApiFixture
{
    private readonly CapturedLogs _logs = new();

    protected override void MoreServices(IServiceCollection services)
        => services.AddSerilog(logger => logger.MinimumLevel.Is(LogEventLevel.Verbose).WriteTo.Sink(_logs), preserveStaticLogger: true);

    [Test]
    public async Task Proxy_WhenNewEmail_ShouldCreateApprovedAccountAndCookie()
    {
        using var client = ProxyClient("sam@example.test", "Sam Smith");

        var first = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;
        client.DefaultRequestHeaders.Remove(FakeProxyReader.EMAIL_HEADER);
        client.DefaultRequestHeaders.Remove(FakeProxyReader.NAME_HEADER);
        var viaCookie = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        first.SignedIn.ShouldBeTrue();
        first.Email.ShouldBe("sam@example.test");
        first.Name.ShouldBe("Sam Smith");
        first.State.ShouldBe("approved");
        first.IsAdmin.ShouldBeFalse();
        viaCookie.Email.ShouldBe("sam@example.test");
    }

    [Test]
    public async Task Proxy_WhenNoNameSent_ShouldNameThemFromTheEmail()
    {
        using var client = ProxyClient("Pat.Jones@Example.Test");

        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        me.Email.ShouldBe("pat.jones@example.test");
        me.Name.ShouldBe("pat.jones");
    }

    [Test]
    public async Task Proxy_WhenAdminEmailIsBootstrap_ShouldBeAdmin()
    {
        using var client = ProxyClient(ADMIN_EMAIL);

        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        me.State.ShouldBe("approved");
        me.IsAdmin.ShouldBeTrue();
    }

    [Test]
    public async Task Proxy_WhenFirstVisitsRace_ShouldSignBothIn()
    {
        using var one = ProxyClient("racer@example.test");
        using var two = ProxyClient("racer@example.test");

        var both = await Task.WhenAll(one.GetFromJsonAsync<MeDto>("/api/me"), two.GetFromJsonAsync<MeDto>("/api/me"));

        both.ShouldAllBe(me => me!.SignedIn && me.Email == "racer@example.test");
    }

    [Test]
    public async Task Proxy_WhenRejected_ShouldGetNoSessionAndRefusedDisabled()
    {
        var email = await TestUsers.RejectedAsync("gone@example.test");
        using var client = ProxyClient(email);

        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;
        var options = JsonNode.Parse(await client.GetStringAsync("/api/auth/options"))!;
        var probe = await client.GetAsync("/api/probes/ping");

        me.SignedIn.ShouldBeFalse();
        options["proxy"]!["refused"]!.GetValue<string>().ShouldBe("account_disabled");
        probe.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Proxy_WhenRejectedWithCookie_ShouldEndTheCookie()
    {
        using var client = await CookieClient(await TestUsers.ApprovedAsync("was-in@example.test"));
        await TestUsers.RejectedAsync("gone2@example.test");
        client.DefaultRequestHeaders.Add(FakeProxyReader.EMAIL_HEADER, "gone2@example.test");
        (await client.GetFromJsonAsync<MeDto>("/api/me"))!.SignedIn.ShouldBeFalse();
        client.DefaultRequestHeaders.Remove(FakeProxyReader.EMAIL_HEADER);

        var afterwards = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        afterwards.SignedIn.ShouldBeFalse();
    }

    [Test]
    public async Task Proxy_WhenNoIdentityAndNoCookie_ShouldBe401AndRefusedNoIdentity()
    {
        var probe = await AnonymousClient.GetAsync("/api/probes/ping");
        var options = JsonNode.Parse(await AnonymousClient.GetStringAsync("/api/auth/options"))!;

        probe.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await probe.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("not_signed_in");
        options["proxy"]!["refused"]!.GetValue<string>().ShouldBe("no_identity");
    }

    [Test]
    public async Task Proxy_WhenSignedIn_ShouldHaveNoRefusal()
    {
        using var client = ProxyClient("fine@example.test");

        var options = JsonNode.Parse(await client.GetStringAsync("/api/auth/options"))!;

        options["proxy"]!["refused"].ShouldBeNull();
    }

    [Test]
    public async Task Proxy_WhenNoIdentityButCookie_ShouldUseCookie()
    {
        using var client = await CookieClient(await TestUsers.ApprovedAsync("cookie@example.test"));

        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;
        var options = JsonNode.Parse(await client.GetStringAsync("/api/auth/options"))!;

        me.Email.ShouldBe("cookie@example.test");
        options["proxy"]!["refused"].ShouldBeNull();
    }

    [Test]
    public async Task Proxy_WhenIdentityMatchesCookie_ShouldKeepCookie()
    {
        using var client = await CookieClient(await TestUsers.ApprovedAsync("same@example.test"));
        client.DefaultRequestHeaders.Add(FakeProxyReader.EMAIL_HEADER, "Same@Example.test");

        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        me.Email.ShouldBe("same@example.test");
    }

    [Test]
    public async Task Proxy_WhenIdentityChanges_ShouldReplaceCookie()
    {
        using var client = await CookieClient(await TestUsers.ApprovedAsync("joel@example.test"));
        client.DefaultRequestHeaders.Add(FakeProxyReader.EMAIL_HEADER, "sam@example.test");

        var asSam = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;
        client.DefaultRequestHeaders.Remove(FakeProxyReader.EMAIL_HEADER);
        var cookieAlone = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        asSam.Email.ShouldBe("sam@example.test");
        cookieAlone.Email.ShouldBe("sam@example.test");
    }

    [Test]
    public async Task Proxy_OnPassThroughPath_ShouldIgnoreIdentity()
    {
        using var client = ProxyClient("sneaky@example.test");

        (await client.GetAsync("/health")).StatusCode.ShouldBe(HttpStatusCode.OK);
        client.DefaultRequestHeaders.Remove(FakeProxyReader.EMAIL_HEADER);
        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        me.SignedIn.ShouldBeFalse();
    }

    [Test]
    public async Task Proxy_ConfirmPhone_ShouldMintCodeForProxyPerson()
    {
        using var client = ProxyClient("phone@example.test");
        var challenge = Convert.ToBase64String(new byte[32]).TrimEnd('=').Replace('+', '-').Replace('/', '_');

        var response = await client.PostAsJsonAsync("/api/auth/device-sessions/codes", new { challenge, state = "Zm9vYmFyYmF6cXV4", deviceName = "Pixel 9" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["openAppUrl"]!.GetValue<string>().ShouldContain("code=");
    }

    [Test]
    public async Task Invites_InProxyMode_ShouldBe409()
    {
        using var admin = ProxyClient(ADMIN_EMAIL);

        var response = await admin.PostAsJsonAsync("/api/admin/invites", new { emails = new[] { "new@example.test" }, role = "member" });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("proxy_sign_in");
    }

    [Test]
    public async Task Proxy_ShouldNotLogEmailOrHeader()
    {
        const string who = "logged.secret@example.test";
        var rejected = await TestUsers.RejectedAsync("rejected.secret@example.test");
        using var ok = ProxyClient(who, "Secret Name");
        using var refused = ProxyClient(rejected);

        await ok.GetAsync("/api/me");
        await refused.GetAsync("/api/me");
        await AnonymousClient.GetAsync("/api/me");

        _logs.Lines.ShouldNotBeEmpty();
        var leaks = _logs.Lines.Where(line => line.Contains(".secret@", StringComparison.OrdinalIgnoreCase) || line.Contains("Secret Name", StringComparison.OrdinalIgnoreCase)
            || line.Contains(FakeProxyReader.EMAIL_HEADER, StringComparison.OrdinalIgnoreCase)).ToList();
        leaks.ShouldBeEmpty();
    }
}
