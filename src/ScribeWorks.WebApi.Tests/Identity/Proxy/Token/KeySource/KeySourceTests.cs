using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Token;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit.Token;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.Token.KeySource;

[TestFixture]
public class KeySourceTests : KeySourceFixture
{
    [Test]
    public async Task KeySource_WhenJwksUrlSet_ShouldUseIt()
    {
        Keys.SetDefaultKids("direct-jwks");

        var set = await NewSource(TestProxySigningKeys.JWKS_URL).GetAsync("direct-jwks", CancellationToken.None);

        Keys.DiscoveryRequestCount.ShouldBe(0);
        Keys.JwksRequestCount.ShouldBe(1);
        set.ShouldNotBeNull();
        set.Keys.Select(key => key.KeyId).ShouldBe(["direct-jwks"]);
        set.Issuer.ShouldBe(TestProxySigningKeys.ISSUER);
    }

    [Test]
    public async Task KeySource_WhenOnlyIssuer_ShouldDiscover()
    {
        Keys.SetDefaultKids("discovered");

        var set = await NewSource().GetAsync("discovered", CancellationToken.None);

        Keys.DiscoveryRequestCount.ShouldBe(1);
        Keys.JwksRequestCount.ShouldBe(1);
        set.ShouldNotBeNull();
        set.Keys.Select(key => key.KeyId).ShouldBe(["discovered"]);
    }

    [Test]
    public async Task KeySource_WhenKeyIsKnown_ShouldServeFromCache()
    {
        var source = NewSource(TestProxySigningKeys.JWKS_URL);

        await source.GetAsync("proxy-key-1", CancellationToken.None);
        await source.GetAsync("proxy-key-1", CancellationToken.None);
        await source.GetAsync(null, CancellationToken.None);

        Keys.JwksRequestCount.ShouldBe(1);
    }

    [Test]
    public async Task KeySource_WhenCacheIsOld_ShouldReadAgain()
    {
        var source = NewSource(TestProxySigningKeys.JWKS_URL);
        await source.GetAsync("proxy-key-1", CancellationToken.None);

        Clock.Advance(TimeSpan.FromMinutes(61));
        await source.GetAsync("proxy-key-1", CancellationToken.None);

        Keys.JwksRequestCount.ShouldBe(2);
    }

    [Test]
    public async Task KeySource_WhenUnknownKid_ShouldRefetchOnce()
    {
        Keys.EnqueueJwksBatches(["first-key"], ["second-key"]);
        var source = NewSource(TestProxySigningKeys.JWKS_URL);

        var set = await source.GetAsync("second-key", CancellationToken.None);

        Keys.JwksRequestCount.ShouldBe(2);
        set.ShouldNotBeNull();
        set.Keys.Select(key => key.KeyId).ShouldBe(["second-key"]);
    }

    [Test]
    public async Task KeySource_WhenKidStaysUnknown_ShouldNotRefetchAgainWithinAMinute()
    {
        var source = NewSource(TestProxySigningKeys.JWKS_URL);

        await source.GetAsync("nobody", CancellationToken.None);
        await source.GetAsync("nobody", CancellationToken.None);
        await source.GetAsync("someone-else", CancellationToken.None);
        Keys.JwksRequestCount.ShouldBe(2);

        Clock.Advance(TimeSpan.FromSeconds(61));
        await source.GetAsync("nobody", CancellationToken.None);

        Keys.JwksRequestCount.ShouldBe(3);
    }

    [Test]
    public async Task KeySource_ShouldNotFetchAtStartup()
    {
        _ = Registered;
        using var client = AnonymousClient;
        (await client.GetAsync("/api/me")).EnsureSuccessStatusCode();
        Keys.Requests.ShouldBeEmpty();

        var set = await Registered.GetAsync("proxy-key-1", CancellationToken.None);

        set.ShouldNotBeNull();
        Keys.DiscoveryRequestCount.ShouldBe(1);
    }

    [Test]
    public void KeySource_ShouldBeRegisteredForTheSeam()
    {
        Factory.Services.GetRequiredService<IProxyKeySource>().ShouldBeOfType<ProxyKeySource>();
    }

    [Test]
    public async Task KeySource_WhenUnreachable_ShouldReturnNullAndLogOnce()
    {
        Keys.FailJwks();
        var source = NewSource(TestProxySigningKeys.JWKS_URL);

        (await source.GetAsync("proxy-key-1", CancellationToken.None)).ShouldBeNull();
        (await source.GetAsync("proxy-key-1", CancellationToken.None)).ShouldBeNull();
        Clock.Advance(TimeSpan.FromSeconds(20));
        (await source.GetAsync("proxy-key-1", CancellationToken.None)).ShouldBeNull();

        Logs.Lines.Count.ShouldBe(1);
        Logs.Lines[0].ShouldContain("503");
        Keys.JwksRequestCount.ShouldBe(2);
    }

    [Test]
    public async Task KeySource_WhenFetchFailsAfterSuccess_ShouldKeepServingKnownKeys()
    {
        var source = NewSource(TestProxySigningKeys.JWKS_URL);
        await source.GetAsync("proxy-key-1", CancellationToken.None);
        Keys.FailJwks();
        Clock.Advance(TimeSpan.FromMinutes(61));

        var set = await source.GetAsync("proxy-key-1", CancellationToken.None);

        set.ShouldNotBeNull();
        Logs.Lines.Count.ShouldBe(1);
    }

    [Test]
    public async Task KeySource_WhenDiscoveredJwksIsNotHttps_ShouldRefuse()
    {
        Keys.DiscoveredJwksUri = "http://login.example.com/jwks";

        var set = await NewSource().GetAsync("proxy-key-1", CancellationToken.None);

        set.ShouldBeNull();
        Keys.JwksRequestCount.ShouldBe(0);
        Logs.Lines.Count.ShouldBe(1);
    }

    [Test]
    public async Task KeySource_WhenDiscoveredIssuerDiffers_ShouldRefuse()
    {
        Keys.DiscoveredIssuer = "https://other.example.com";

        var set = await NewSource().GetAsync("proxy-key-1", CancellationToken.None);

        set.ShouldBeNull();
        Keys.JwksRequestCount.ShouldBe(0);
    }

    [TestCase("http://localhost/jwks", "https://login.example.com", false)]
    [TestCase("https://login.example.com/jwks", "https://login.example.com", true)]
    [TestCase("http://localhost:5000/jwks", "http://localhost:5000", true)]
    [TestCase("https://user:pw@login.example.com/jwks", "https://login.example.com", false)]
    public void IsDiscoveredJwksUrl_WhenGivenAnAddress_ShouldAllowOnlyCheckedOnes(string jwksUri, string issuer, bool expected)
    {
        ProxyKeySource.IsDiscoveredJwksUrl(issuer, jwksUri).ShouldBe(expected);
    }
}
