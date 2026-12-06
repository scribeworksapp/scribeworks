using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy;

// C5, in order: /mcp (SCR-7's rule 0), app request, device bearer, proxy on and not pass-through, else the cookie.
[TestFixture]
public class SchemeSelectorTests
{
    private const string COOKIE = CookieAuthenticationDefaults.AuthenticationScheme;

    [TestCase("/mcp")]
    [TestCase("/MCP/tools")]
    public void Select_WhenMcpPath_ShouldBeAgentBearerEvenWithProxyOnAndADeviceBearer(string path)
    {
        var context = ContextFor(path, proxyOn: true);
        context.Request.Headers.Authorization = "Bearer secret";

        SchemeSelector.Select(context).ShouldBe(AgentPolicy.SCHEME);
    }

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
