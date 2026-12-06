using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;
using ScribeWorks.WebApi.Tests.Probes;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy;

// SCRIBEWORKS_TRUSTED_PROXIES: a request from a listed network takes its address from the last X-Forwarded-For entry, one
// hop only; from anywhere else, or from no address, X-Forwarded-For is ignored. The raw peer is kept either way.
[TestFixture]
public class TrustedProxiesTests : ApiTestFixture
{
    private const string PROXY = "10.0.0.1";

    protected override Dictionary<string, string?> ExtraConfig => new() { [TrustedProxiesSetup.CONFIG_KEY] = " 10.0.0.0/8 , 2001:db8:ffff::1" };

    protected override Action<IServiceCollection>? ConfigureTestServices => TestRemoteAddress.AddTo;

    [TestCase(PROXY)]
    [TestCase("::ffff:10.0.0.1")]
    [TestCase("2001:db8:ffff::1")]
    public async Task TrustedProxies_WhenPeerIsListed_ShouldUseForwardedFor(string peer)
    {
        var seen = await ProbeAsync(peer, "203.0.113.9, 198.51.100.7");

        seen.Remote.ShouldBe("198.51.100.7");
        seen.Peer.ShouldBe(peer);
    }

    [TestCase("203.0.113.9")]
    [TestCase("2001:db8:ffff::2")]
    [TestCase("127.0.0.1")]
    [TestCase("::1")]
    public async Task TrustedProxies_WhenPeerIsNotListed_ShouldIgnoreForwardedFor(string peer)
    {
        var seen = await ProbeAsync(peer, "198.51.100.7");

        seen.Remote.ShouldBe(peer);
    }

    [Test]
    public async Task TrustedProxies_WhenNoRemoteAddress_ShouldIgnoreForwardedFor()
    {
        var seen = await ProbeAsync(null, "198.51.100.7");

        seen.Remote.ShouldBeNull();
    }

    [Test]
    public void IsTrusted_ShouldAcceptLoopbackAndListedNetworksIncludingMappedForms()
    {
        var trusted = new TrustedPeer(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { [TrustedProxiesSetup.CONFIG_KEY] = "10.0.0.0/8" }).Build());

        trusted.IsTrusted(IPAddress.Parse("10.1.2.3")).ShouldBeTrue();
        trusted.IsTrusted(IPAddress.Parse("::ffff:10.1.2.3")).ShouldBeTrue();
        trusted.IsTrusted(IPAddress.Loopback).ShouldBeTrue();
        trusted.IsTrusted(IPAddress.Parse("11.0.0.1")).ShouldBeFalse();
        trusted.IsTrusted(null).ShouldBeFalse();
    }

    [TestCase("10.0.0.0/33")]
    [TestCase("proxy.internal")]
    [TestCase("10.0.0.0/8,,fd00::/8;")]
    public void Startup_WhenTrustedProxiesHasABadEntry_ShouldFailBeforeTheDatabaseExists(string value)
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = TestAppFactory.Create(dbPath, "admin@example.test", new FakeTimeProvider(), new() { [TrustedProxiesSetup.CONFIG_KEY] = value });

            var error = Should.Throw<Exception>(() => factory.Services);

            AllMessages(error).ShouldContain($"{TrustedProxiesSetup.CONFIG_KEY} has '", Case.Sensitive);
            File.Exists(dbPath).ShouldBeFalse("a bad value must stop startup before the migrations create the database");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public void Startup_WhenProxySettingIsBad_ShouldFailNamingIt()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = TestAppFactory.Create(dbPath, "admin@example.test", new FakeTimeProvider(), new()
            {
                [ProxySignInSettings.EMAIL_HEADER_KEY] = "Remote-Email",
                [ProxySignInSettings.REQUIRE_APPROVAL_KEY] = "sometimes",
            });

            var error = Should.Throw<Exception>(() => factory.Services);

            AllMessages(error).ShouldContain(ProxySignInSettings.REQUIRE_APPROVAL_KEY);
            File.Exists(dbPath).ShouldBeFalse();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private async Task<RemoteAddressProbeController.RemoteAddressProbe> ProbeAsync(string? peer, string forwardedFor)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/probes/remote-address");
        if (peer != null)
        {
            request.Headers.Add(TestRemoteAddress.HEADER, peer);
        }
        request.Headers.Add("X-Forwarded-For", forwardedFor);
        using var response = await AnonymousClient.SendAsync(request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<RemoteAddressProbeController.RemoteAddressProbe>())!;
    }

    private static string AllMessages(Exception error)
    {
        var messages = new List<string>();
        for (Exception? current = error; current != null; current = current.InnerException)
        {
            messages.Add(current.Message);
        }
        return string.Join(" | ", messages);
    }
}
