using System.Net;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.Header;

// The real header reader (UseFakeReader off): the email and name headers count only from loopback or a trusted proxy, by the
// raw peer, and never on a pass-through path.
[TestFixture]
public class ProxyHeaderReaderTests : ProxyApiFixture
{
    private const string NAME_HEADER = "X-Auth-Request-User";

    private const string LOOPBACK = "127.0.0.1";

    private const string TRUSTED = "10.0.4.12";

    private const string UNTRUSTED = "172.18.0.1";

    protected override bool UseFakeReader => false;

    protected override Dictionary<string, string?> MoreConfig => new()
    {
        [ProxySignInSettings.NAME_HEADER_KEY] = NAME_HEADER,
        [TrustedProxiesSetup.CONFIG_KEY] = "10.0.4.0/24",
    };

    [TestCase(LOOPBACK)]
    [TestCase(TRUSTED)]
    public async Task HeaderReader_WhenTrustedPeer_ShouldReturnEmailAndName(string peer)
    {
        var read = await ReadAsync(peer, (PROXY_EMAIL_HEADER, " Sam.Lee@Example.com "), (NAME_HEADER, "Sam Lee"));

        read.Identity.ShouldBe(new ProxyIdentity("sam.lee@example.com", "Sam Lee"));
        read.Checks.Select(check => (check.Name, check.Outcome)).ShouldBe(
            [("peer", ProxyCheckOutcome.Passed), ("header", ProxyCheckOutcome.Passed), ("email", ProxyCheckOutcome.Passed), ("name", ProxyCheckOutcome.Passed)]);
        read.Checks[0].Detail.ShouldBe($"{peer} · a trusted proxy");
        read.Checks[1].Detail.ShouldBe($"{PROXY_EMAIL_HEADER} · present");
        read.Checks[2].Detail.ShouldBe("sam.lee@example.com");
        read.Checks[3].Detail.ShouldBe("\"Sam Lee\"");
    }

    [Test]
    public async Task HeaderReader_WhenNoNameHeader_ShouldUseTheEmail()
    {
        var read = await ReadAsync(LOOPBACK, (PROXY_EMAIL_HEADER, "sam@example.com"));

        read.Identity.ShouldBe(new ProxyIdentity("sam@example.com", null));
        read.Checks[3].Detail.ShouldBe("No name header, the email is used");
    }

    [Test]
    public async Task HeaderReader_WhenUntrustedPeer_ShouldIgnoreAndFailPeer()
    {
        var read = await ReadAsync(UNTRUSTED, (PROXY_EMAIL_HEADER, "sam@example.com"));

        read.Identity.ShouldBeNull();
        read.Checks.Select(check => check.Outcome).ShouldBe(
            [ProxyCheckOutcome.Failed, ProxyCheckOutcome.NotChecked, ProxyCheckOutcome.NotChecked, ProxyCheckOutcome.NotChecked]);
        read.Checks[0].Detail.ShouldBe("172.18.0.1 · not in 10.0.4.0/24, 127.0.0.1");
        read.Checks[1].Detail.ShouldBe($"{PROXY_EMAIL_HEADER} · present, ignored");
        read.Checks.Select(check => check.Detail).ShouldNotContain(detail => detail.Contains("sam@example.com"));
    }

    [Test]
    public async Task HeaderReader_WhenUntrustedPeerAndNoHeader_ShouldSayNotInTheRequest()
    {
        var read = await ReadAsync(UNTRUSTED);

        read.Identity.ShouldBeNull();
        read.Checks[1].Detail.ShouldBe("Not in the request");
    }

    [Test]
    public async Task HeaderReader_WhenTrustedPeerAndNoHeader_ShouldFailHeader()
    {
        var read = await ReadAsync(TRUSTED);

        read.Identity.ShouldBeNull();
        read.Checks.Select(check => check.Outcome).ShouldBe(
            [ProxyCheckOutcome.Passed, ProxyCheckOutcome.Failed, ProxyCheckOutcome.NotChecked, ProxyCheckOutcome.NotChecked]);
        read.Checks[1].Detail.ShouldBe("Not in the request");
    }

    [Test]
    public async Task HeaderReader_WhenForwardedForClaimsTrusted_ShouldStillUseRawPeer()
    {
        var context = new DefaultHttpContext { Request = { Path = "/api/me" } };
        context.Connection.RemoteIpAddress = IPAddress.Parse(UNTRUSTED);
        context.Features.Set<IProxyPeer>(new CapturedPeer(IPAddress.Parse(UNTRUSTED)));
        context.Request.Headers[PROXY_EMAIL_HEADER] = "sam@example.com";
        context.Request.Headers["X-Forwarded-For"] = LOOPBACK;

        var read = await Reader.ReadAsync(context.Request, CancellationToken.None);

        read.Identity.ShouldBeNull();
        read.Checks[0].Outcome.ShouldBe(ProxyCheckOutcome.Failed);
    }

    [Test]
    public async Task HeaderReader_WhenNoPeer_ShouldReturnNoIdentity()
    {
        var context = new DefaultHttpContext { Request = { Path = "/api/me" } };
        context.Request.Headers[PROXY_EMAIL_HEADER] = "sam@example.com";

        var read = await Reader.ReadAsync(context.Request, CancellationToken.None);

        read.Identity.ShouldBeNull();
        read.Checks[0].Detail.ShouldStartWith("Unknown address");
    }

    [TestCase("   ", "Blank")]
    [TestCase("a@example.com,b@example.com", "Sent twice")]
    public async Task HeaderReader_WhenSentTwiceOrBlank_ShouldReturnNoIdentity(string value, string expected)
    {
        var values = expected == "Sent twice" ? value.Split(',') : [value];
        var context = ContextWithPeer(LOOPBACK);
        context.Request.Headers[PROXY_EMAIL_HEADER] = new Microsoft.Extensions.Primitives.StringValues(values);

        var read = await Reader.ReadAsync(context.Request, CancellationToken.None);

        read.Identity.ShouldBeNull();
        read.Checks[1].Outcome.ShouldBe(ProxyCheckOutcome.Failed);
        read.Checks[1].Detail.ShouldBe(expected);
    }

    [TestCase("not-an-email")]
    [TestCase("two@@example.com")]
    [TestCase("@example.com")]
    [TestCase("sam@")]
    [TestCase("sa m@example.com")]
    public async Task HeaderReader_WhenEmailNotUsable_ShouldReturnNoIdentity(string value)
    {
        var read = await ReadAsync(LOOPBACK, (PROXY_EMAIL_HEADER, value));

        read.Identity.ShouldBeNull();
        read.Checks[2].Outcome.ShouldBe(ProxyCheckOutcome.Failed);
        read.Checks[2].Detail.ShouldBe("Not a usable email");
    }

    [TestCase("/health")]
    [TestCase("/api/hooks/fetch")]
    [TestCase("/api/app/recordings")]
    public async Task HeaderReader_OnPassThroughPath_ShouldIgnoreForgedEmail(string path)
    {
        var context = ContextWithPeer(TRUSTED, path);
        context.Request.Headers[PROXY_EMAIL_HEADER] = "forged@example.com";
        var identityReader = Factory.Services.GetRequiredService<IProxyIdentityReader>();

        var read = await identityReader.ReadAsync(context.Request, CancellationToken.None);

        read.Identity.ShouldBeNull();
        read.Checks.ShouldBeEmpty();
    }

    [Test]
    public async Task HeaderReader_OutsidePassThrough_ShouldReadThroughTheDispatcher()
    {
        var context = ContextWithPeer(TRUSTED, "/api/me");
        context.Request.Headers[PROXY_EMAIL_HEADER] = "sam@example.com";

        var read = await Factory.Services.GetRequiredService<IProxyIdentityReader>().ReadAsync(context.Request, CancellationToken.None);

        read.Identity.ShouldBe(new ProxyIdentity("sam@example.com", null));
    }

    private IProxyHeaderReader Reader => Factory.Services.GetRequiredService<IProxyHeaderReader>();

    private Task<ProxyRead> ReadAsync(string peer, params (string Name, string Value)[] headers)
    {
        var context = ContextWithPeer(peer);
        foreach (var (name, value) in headers)
        {
            context.Request.Headers[name] = value;
        }
        return Reader.ReadAsync(context.Request, CancellationToken.None);
    }

    private static DefaultHttpContext ContextWithPeer(string peer, string path = "/api/me")
    {
        var context = new DefaultHttpContext { Request = { Path = path } };
        context.Connection.RemoteIpAddress = IPAddress.Parse(peer);
        context.Features.Set<IProxyPeer>(new CapturedPeer(IPAddress.Parse(peer)));
        return context;
    }

    private sealed class CapturedPeer(IPAddress? remoteAddress) : IProxyPeer
    {
        public IPAddress? RemoteAddress { get; } = remoteAddress;
    }
}
