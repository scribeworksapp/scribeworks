using System.Text;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using Serilog;
using Serilog.Events;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit.Token;
using ScribeWorks.WebApi.Tests.Identity.Proxy.SignIn;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.Token.Reader;

// The real token reader (UseFakeReader off): header, signature, issuer and audience, expiry, email and name, each a check.
[TestFixture]
public class ProxyTokenReaderTests : TokenReaderFixture
{
    private readonly CapturedLogs _logs = new();

    protected override void MoreServices(IServiceCollection services)
        => services.AddSerilog(logger => logger.MinimumLevel.Is(LogEventLevel.Verbose).WriteTo.Sink(_logs), preserveStaticLogger: true);

    [Test]
    public async Task TokenReader_WhenValid_ShouldReturnEmailAndName()
    {
        var token = Mint(email: " Joel@Acme.Example ");

        var read = await ReadAsync(token);

        read.Identity.ShouldBe(new ProxyIdentity("joel@acme.example", "Joel"));
        Outcomes(read).ShouldBe(
            [
                ("header", ProxyCheckOutcome.Passed), ("signature", ProxyCheckOutcome.Passed), ("issuer_audience", ProxyCheckOutcome.Passed),
                ("expiry", ProxyCheckOutcome.Passed), ("email", ProxyCheckOutcome.Passed), ("name", ProxyCheckOutcome.Passed),
            ]);
        read.Checks[0].Detail.ShouldBe($"{PROXY_TOKEN_HEADER} · {Encoding.UTF8.GetByteCount(token):N0} bytes");
        read.Checks[1].Detail.ShouldBe("Valid · key 7f3a…");
        read.Checks[2].Detail.ShouldBe("Both match");
        read.Checks[3].Detail.ShouldBe("In 1 h 0 m");
        read.Checks[4].Detail.ShouldBe("joel@acme.example");
        read.Checks[5].Detail.ShouldBe("\"Joel\"");
    }

    [Test]
    public async Task TokenReader_WhenNoNameClaim_ShouldUseTheEmail()
    {
        var read = await ReadAsync(Mint(name: null));

        read.Identity.ShouldBe(new ProxyIdentity("joel@acme.example", null));
        read.Checks[5].Detail.ShouldBe("No name claim, the email is used");
    }

    [Test]
    public async Task TokenReader_WhenNoEmailClaim_ShouldFailEmail()
    {
        var read = await ReadAsync(Mint(email: null));

        read.Identity.ShouldBeNull();
        Outcomes(read).Select(check => check.Outcome).ShouldBe(
            [ProxyCheckOutcome.Passed, ProxyCheckOutcome.Passed, ProxyCheckOutcome.Passed, ProxyCheckOutcome.Passed, ProxyCheckOutcome.Failed, ProxyCheckOutcome.NotChecked]);
        read.Checks[4].Detail.ShouldBe("No email claim");
    }

    [Test]
    public async Task TokenReader_WhenExpired_ShouldFailExpiry()
    {
        var token = Mint();
        Clock.Advance(TimeSpan.FromHours(1) + TimeSpan.FromMinutes(5));

        var read = await ReadAsync(token);

        read.Identity.ShouldBeNull();
        Outcomes(read).Select(check => check.Outcome).ShouldBe(
            [ProxyCheckOutcome.Passed, ProxyCheckOutcome.Passed, ProxyCheckOutcome.Passed, ProxyCheckOutcome.Failed, ProxyCheckOutcome.NotChecked, ProxyCheckOutcome.NotChecked]);
        read.Checks[3].Detail.ShouldBe("Token expired 5 min ago");
    }

    [Test]
    public async Task TokenReader_WhenWrongAudience_ShouldFailIssuerAudience()
    {
        var read = await ReadAsync(Mint(audience: "grafana"));

        read.Identity.ShouldBeNull();
        Outcomes(read).Select(check => check.Outcome).ShouldBe(
            [ProxyCheckOutcome.Passed, ProxyCheckOutcome.Passed, ProxyCheckOutcome.Failed, ProxyCheckOutcome.NotChecked, ProxyCheckOutcome.NotChecked, ProxyCheckOutcome.NotChecked]);
        read.Checks[2].Detail.ShouldBe("Audience is grafana, expected scribeworks-prod");
    }

    [Test]
    public async Task TokenReader_WhenBadSignature_ShouldFailSignature()
    {
        using var other = new TestProxySigningKeys();
        var forged = other.MintToken("7f3a-key", Clock.GetUtcNow(), AUDIENCE, new Dictionary<string, object> { ["email"] = "joel@acme.example" });

        var read = await ReadAsync(forged);

        read.Identity.ShouldBeNull();
        Outcomes(read).Select(check => check.Outcome).ShouldBe(
            [ProxyCheckOutcome.Passed, ProxyCheckOutcome.Failed, ProxyCheckOutcome.NotChecked, ProxyCheckOutcome.NotChecked, ProxyCheckOutcome.NotChecked, ProxyCheckOutcome.NotChecked]);
        read.Checks[1].Detail.ShouldBe("Signature doesn't match any key from the issuer");
    }

    [Test]
    public async Task TokenReader_WhenBearerPrefix_ShouldStillVerify()
    {
        var read = await ReadAsync($"Bearer {Mint()}");

        read.Identity.ShouldBe(new ProxyIdentity("joel@acme.example", "Joel"));
    }

    [Test]
    public async Task TokenReader_WhenNoneAlgorithm_ShouldFail()
    {
        var header = Base64UrlEncoder.Encode("""{"alg":"none","typ":"JWT"}""");
        var payload = Base64UrlEncoder.Encode(
            $$"""{"iss":"{{PROXY_ISSUER}}","aud":"{{AUDIENCE}}","email":"joel@acme.example","exp":{{Clock.GetUtcNow().AddHours(1).ToUnixTimeSeconds()}}}""");

        var read = await ReadAsync($"{header}.{payload}.");

        read.Identity.ShouldBeNull();
        read.Checks.Single(check => check.Name == "signature").Outcome.ShouldBe(ProxyCheckOutcome.Failed);
    }

    [Test]
    public async Task TokenReader_WhenNoHeader_ShouldFailHeaderAndNotFetchKeys()
    {
        var read = await ReadAsync(null);

        read.Identity.ShouldBeNull();
        Outcomes(read).Select(check => check.Outcome).ShouldBe(
            [ProxyCheckOutcome.Failed, .. Enumerable.Repeat(ProxyCheckOutcome.NotChecked, 5)]);
        read.Checks[0].Detail.ShouldBe("Not in the request");
        Keys.Requests.ShouldBeEmpty();
    }

    [Test]
    public async Task TokenReader_WhenNotAToken_ShouldFailSignatureAndNotFetchKeys()
    {
        var read = await ReadAsync("not-a-token");

        read.Identity.ShouldBeNull();
        read.Checks[1].Outcome.ShouldBe(ProxyCheckOutcome.Failed);
        Keys.Requests.ShouldBeEmpty();
    }

    [Test]
    public async Task TokenReader_ShouldNeverLogTheToken()
    {
        var valid = Mint();
        var expired = Mint(issuedAt: Clock.GetUtcNow().AddDays(-1));
        var wrongAudience = Mint(audience: "grafana");
        using var other = new TestProxySigningKeys();
        var forged = other.MintToken("7f3a-key", Clock.GetUtcNow(), AUDIENCE);
        string[] tokens = [valid, expired, wrongAudience, forged];

        foreach (var token in tokens)
        {
            await ReadAsync(token);
        }

        _logs.Lines.ShouldNotBeEmpty();
        foreach (var token in tokens)
        {
            foreach (var part in token.Split('.'))
            {
                _logs.Lines.ShouldAllBe(line => !line.Contains(part));
            }
        }
    }
}

// The issuer's key set cannot be fetched. The key source's cache lives as long as its host, so this has a host of its own.
[TestFixture]
public class ProxyTokenReaderNoKeysTests : TokenReaderFixture
{
    [Test]
    public async Task TokenReader_WhenNoKeys_ShouldFailSignatureUnreachable()
    {
        Keys.FailJwks();

        var read = await ReadAsync(Mint());

        read.Identity.ShouldBeNull();
        Outcomes(read).Select(check => check.Outcome).ShouldBe(
            [ProxyCheckOutcome.Passed, ProxyCheckOutcome.Failed, .. Enumerable.Repeat(ProxyCheckOutcome.NotChecked, 4)]);
        read.Checks[1].Detail.ShouldBe("Issuer's key set unreachable");
    }
}
