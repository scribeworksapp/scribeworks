using ScribeWorks.WebApi.Features.Agents.OAuth;

namespace ScribeWorks.WebApi.Tests.Agents.Data;

// Ported from SlideWorks' registration cases (pure unit tests).
[TestFixture]
public class RedirectUriRulesTests
{
    [TestCase("http://127.0.0.1:33418/callback")]
    [TestCase("http://localhost:6274/oauth/callback")]
    [TestCase("http://[::1]:8080/cb")]
    [TestCase("https://claude.ai/api/mcp/auth_callback")]
    [TestCase("https://xn--pple-43d.com/cb")]
    [TestCase("com.example.app:/oauth/callback")]
    [TestCase("com.example.app://callback")]
    [TestCase("cursor://anysphere.cursor-mcp/oauth/callback")]
    public void RedirectUriRules_WhenAcceptable_ShouldAccept(string redirect)
    {
        RedirectUriRules.IsAcceptable(redirect).ShouldBeTrue();
    }

    [TestCase("http://example.com/callback")]
    [TestCase("http://192.168.1.10:8080/callback")]
    [TestCase("http://localhost.evil.example/callback")]
    [TestCase("http://127.0.0.2:8080/callback")]
    [TestCase("https://example.com/callback#fragment")]
    [TestCase("https://user:pass@example.com/callback")]
    [TestCase("cursor://user@anysphere.cursor-mcp/oauth/callback")]
    [TestCase("https://example.com/call back")]
    [TestCase("https://example.com/call\tback")]
    [TestCase("javascript:alert(1)")]
    [TestCase("/relative/callback")]
    [TestCase("relative/callback")]
    [TestCase("https://аpple.com/cb")]
    [TestCase("https://good.example。evil.example/cb")]
    [TestCase("https://good​.example/cb")]
    [TestCase("http://localhost:6274/café")]
    [TestCase("javascript://example.com/%0Aalert(1)")]
    [TestCase("data:text/html,hello")]
    [TestCase("file:///etc/passwd")]
    [TestCase("vbscript:msgbox(1)")]
    [TestCase("blob:https://example.com/0b6f")]
    [TestCase("about:blank")]
    [TestCase("filesystem:https://example.com/temporary/x")]
    [TestCase("ws://localhost:8080/callback")]
    [TestCase("wss://example.com/callback")]
    [TestCase("ftp://example.com/callback")]
    [TestCase("mailto:someone@example.com")]
    [TestCase("tel:+15550100")]
    [TestCase("JavaScript:alert(1)")]
    [TestCase("myapp://callback")]
    [TestCase("myapp:/callback")]
    [TestCase("Cursor://anysphere.cursor-mcp/oauth/callback")]
    [TestCase("Com.Example.App:/callback")]
    [TestCase(null)]
    public void RedirectUriRules_WhenNotAcceptable_ShouldRefuse(string? redirect)
    {
        RedirectUriRules.IsAcceptable(redirect).ShouldBeFalse();
    }

    [Test]
    public void RedirectUriRules_WhenLongerThanTheLimit_ShouldRefuse()
    {
        var redirect = "https://example.com/" + new string('a', RedirectUriRules.MAX_LENGTH - "https://example.com/".Length + 1);

        RedirectUriRules.IsAcceptable(redirect).ShouldBeFalse();
        RedirectUriRules.IsAcceptable(redirect[..^1]).ShouldBeTrue();
    }

    [TestCase("https://claude.ai/cb", "https://claude.ai/cb", true)]
    [TestCase("https://claude.ai/cb", "https://claude.ai/other", false)]
    [TestCase("http://127.0.0.1:1000/cb", "http://127.0.0.1:2000/cb", true)]
    [TestCase("http://localhost/cb", "http://localhost:9/cb", true)]
    [TestCase("http://127.0.0.1:1000/cb", "http://127.0.0.1:2000/other", false)]
    [TestCase("http://127.0.0.1:1000/cb", "http://localhost:1000/cb", false)]
    [TestCase("https://claude.ai:1/cb", "https://claude.ai:2/cb", false)]
    public void RedirectUriRules_WhenMatched_ShouldAllowAnyLoopbackPortOnly(string registered, string requested, bool expected)
    {
        RedirectUriRules.Matches([registered], requested).ShouldBe(expected);
    }
}
