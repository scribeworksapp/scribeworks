using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy;

// C5, in order: app request, device bearer, proxy on and not pass-through, else the cookie. (SCR-7's /mcp rule, rule 0, is
// not here: SCR-7 has not merged.)
[TestFixture]
public class SchemeSelectorTests
{
    private const string COOKIE = CookieAuthenticationDefaults.AuthenticationScheme;

    [Test]
    public void Select_WhenAppRequest_ShouldBeDeviceBearer()
    {
        var context = ContextFor("/api/me", proxyOn: true);
        AppPath.Mark(context);

        SchemeSelector.Select(context).ShouldBe(DeviceBearer.SCHEME);
    }

    [Test]
    public void Select_WhenDeviceBearerPresented_ShouldBeDeviceBearerEvenWithProxyOn()
    {
        var context = ContextFor("/api/me", proxyOn: true);
        context.Request.Headers.Authorization = "Bearer secret";

        SchemeSelector.Select(context).ShouldBe(DeviceBearer.SCHEME);
    }

    [Test]
    public void Select_WhenProxyOnAndPathNotPassThrough_ShouldBeProxySignIn()
    {
        SchemeSelector.Select(ContextFor("/api/me", proxyOn: true)).ShouldBe(ProxySignInHandler.SCHEME);
    }

    [Test]
    public void Select_WhenProxyOnButPathIsPassThrough_ShouldBeCookie()
    {
        SchemeSelector.Select(ContextFor("/health", proxyOn: true)).ShouldBe(COOKIE);
    }

    [Test]
    public void Select_WhenProxyOff_ShouldBeCookie()
    {
        SchemeSelector.Select(ContextFor("/api/me", proxyOn: false)).ShouldBe(COOKIE);
    }

#pragma warning disable AG0043 // a unit test of a pure helper: one throwaway provider per context
    private static DefaultHttpContext ContextFor(string path, bool proxyOn)
    {
        var values = proxyOn ? new Dictionary<string, string?> { [ProxySignInSettings.EMAIL_HEADER_KEY] = "X-Email" } : [];
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(values).Build();
        var services = new ServiceCollection().AddSingleton(new ProxySignInSettings(configuration)).BuildServiceProvider();
        return new DefaultHttpContext { RequestServices = services, Request = { Path = path } };
    }
}
