using Microsoft.AspNetCore.Http;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class PassThroughTests
{
    public static IEnumerable<string> ListedPaths => ProxyPassThroughPaths.All.Select(entry => entry.Path);

    [TestCaseSource(nameof(ListedPaths))]
    public void IsPassThrough_ForEachListedPath_ShouldBeTrue(string listed)
    {
        ProxyPassThroughPaths.IsPassThrough(ContextAt(listed)).ShouldBeTrue();
        ProxyPassThroughPaths.IsPassThrough(ContextAt(listed.TrimEnd('/') + "/deeper")).ShouldBeTrue();
    }

    [TestCase("/oauth/authorize")]
    [TestCase("/api/oauth/consent/abc")]
    [TestCase("/api/me")]
    [TestCase("/")]
    public void IsPassThrough_ForOauthAuthorizeAndConsent_ShouldBeFalse(string path)
    {
        ProxyPassThroughPaths.IsPassThrough(ContextAt(path)).ShouldBeFalse();
    }

    [Test]
    public void IsPassThrough_WhenAppRequestMarked_ShouldBeTrue()
    {
        var context = ContextAt("/api/me");
        AppPath.Mark(context);

        ProxyPassThroughPaths.IsPassThrough(context).ShouldBeTrue();
    }

    [TestCase("/HEALTH")]
    [TestCase("/Api/App/recordings")]
    [TestCase("/.WELL-KNOWN/oauth-protected-resource")]
    public void IsPassThrough_ShouldBeCaseInsensitive(string path)
    {
        ProxyPassThroughPaths.IsPassThrough(ContextAt(path)).ShouldBeTrue();
    }

    [TestCase("/healthz")]
    [TestCase("/mcpx")]
    [TestCase("/api/apple")]
    [TestCase("/api/hooks/fetcher")]
    public void IsPassThrough_ShouldBeSegmentBounded(string path)
    {
        ProxyPassThroughPaths.IsPassThrough(ContextAt(path)).ShouldBeFalse();
    }

    private static DefaultHttpContext ContextAt(string path) => new() { Request = { Path = path } };
}
