using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Agents.Data;

// {public} is worked out in one place: the setting, else the request's origin (pure unit tests).
[TestFixture]
public class PublicUrlsTests
{
    [Test]
    public void PublicUrls_WhenSet_ShouldUseTheSettingWithoutATrailingSlash()
    {
        var urls = New("https://scribe.example.com/", request: "http://internal:8080");

        urls.Base.ShouldBe("https://scribe.example.com");
        urls.Mcp.ShouldBe("https://scribe.example.com/mcp");
    }

    [Test]
    public void PublicUrls_WhenNotSet_ShouldUseTheRequestOrigin()
    {
        New(null, request: "http://localhost:5029").Mcp.ShouldBe("http://localhost:5029/mcp");
    }

    [Test]
    public void PublicUrls_WhenNotSetAndNoRequest_ShouldThrow()
    {
        Should.Throw<InvalidOperationException>(() => New(null, request: null).Base);
    }

    private static PublicUrls New(string? setting, string? request)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(setting == null ? [] : new Dictionary<string, string?> { ["SCRIBEWORKS_PUBLIC_URL"] = setting }).Build();
        var accessor = new HttpContextAccessor();
        if (request != null)
        {
            var uri = new Uri(request);
            var context = new DefaultHttpContext();
            context.Request.Scheme = uri.Scheme;
            context.Request.Host = new HostString(uri.Authority);
            accessor.HttpContext = context;
        }
        return new PublicUrls(configuration, accessor);
    }
}
