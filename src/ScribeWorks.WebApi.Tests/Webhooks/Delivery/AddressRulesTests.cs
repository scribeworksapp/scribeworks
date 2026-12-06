using System.Net;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks.Delivery;

[TestFixture]
public class AddressRulesTests
{
    private readonly FakeHostAddresses _hosts = new();
    private AddressRules _rules = null!;

    [SetUp]
    public void CreateRules() => _rules = new AddressRules(_hosts);

    [TestCase("https://0.0.0.0/h")]
    [TestCase("https://0.1.2.3/h")]
    [TestCase("https://10.1.2.3/h")]
    [TestCase("https://100.64.0.1/h")]
    [TestCase("https://100.127.255.255/h")]
    [TestCase("https://127.0.0.1/h")]
    [TestCase("https://169.254.169.254/h")]
    [TestCase("https://172.16.0.1/h")]
    [TestCase("https://172.31.255.255/h")]
    [TestCase("https://192.0.0.1/h")]
    [TestCase("https://192.0.2.1/h")]
    [TestCase("https://192.168.1.1/h")]
    [TestCase("https://198.18.0.1/h")]
    [TestCase("https://198.51.100.1/h")]
    [TestCase("https://203.0.113.1/h")]
    [TestCase("https://224.0.0.1/h")]
    [TestCase("https://240.0.0.1/h")]
    [TestCase("https://255.255.255.255/h")]
    [TestCase("https://[::]/h")]
    [TestCase("https://[::1]/h")]
    [TestCase("https://[fc00::1]/h")]
    [TestCase("https://[fd12:3456::1]/h")]
    [TestCase("https://[fe80::1]/h")]
    [TestCase("https://[ff02::1]/h")]
    [TestCase("https://[2001:db8::1]/h")]
    [TestCase("https://[::ffff:127.0.0.1]/h")]
    [TestCase("https://[::ffff:10.0.0.1]/h")]
    [TestCase("https://[::ffff:192.168.0.1]/h")]
    [TestCase("https://[2002:7f00:1::1]/h")]
    [TestCase("https://localhost/h")]
    public async Task Address_WhenPersonalAndPrivate_ShouldBeRefused(string url)
    {
        _hosts.Map("localhost", "127.0.0.1", "::1");

        var problem = await _rules.ProblemAsync(url, WebhookScope.User);

        problem.ShouldBe(AddressRules.PRIVATE_NETWORK);
    }

    [Test]
    public async Task Address_WhenPersonalAndAPublicNameResolvesPrivate_ShouldBeRefused()
    {
        _hosts.Map("sneaky.example.test", "10.0.0.5");

        (await _rules.ProblemAsync("https://sneaky.example.test/h", WebhookScope.User)).ShouldBe(AddressRules.PRIVATE_NETWORK);
    }

    [Test]
    public async Task Address_WhenPersonalAndANameHasOnePublicAndOnePrivateAddress_ShouldBeRefused()
    {
        _hosts.Map("mixed.example.test", "93.184.216.34", "192.168.0.9");

        (await _rules.ProblemAsync("https://mixed.example.test/h", WebhookScope.User)).ShouldBe(AddressRules.PRIVATE_NETWORK);
    }

    [TestCase("https://example.test/h")]
    [TestCase("https://93.184.216.34/h")]
    [TestCase("https://8.8.8.8:8443/h")]
    [TestCase("https://[2606:2800:220:1:248:1893:25c8:1946]/h")]
    [TestCase("https://[::ffff:8.8.8.8]/h")]
    public async Task Address_WhenPersonalAndPublic_ShouldPass(string url)
    {
        (await _rules.ProblemAsync(url, WebhookScope.User)).ShouldBeNull();
    }

    [TestCase("http://localhost:5000/h")]
    [TestCase("https://10.0.0.1/h")]
    [TestCase("http://192.168.1.20/h")]
    public async Task Address_WhenServerAndPrivate_ShouldPass(string url)
    {
        (await _rules.ProblemAsync(url, WebhookScope.Server)).ShouldBeNull();
    }

    [Test]
    public async Task Address_WhenPersonalAndHttp_ShouldBeRefused()
    {
        (await _rules.ProblemAsync("http://example.test/h", WebhookScope.User)).ShouldBe("The URL must start with https.");
    }

    [TestCase("not a url", WebhookScope.User)]
    [TestCase("not a url", WebhookScope.Server)]
    [TestCase("/relative/path", WebhookScope.User)]
    [TestCase("ftp://example.test/h", WebhookScope.Server)]
    public async Task Address_WhenNotAWebUrl_ShouldBeRefused(string url, WebhookScope scope)
    {
        (await _rules.ProblemAsync(url, scope)).ShouldBe("That isn't a URL.");
    }

    [Test]
    public void IsPublic_WhenGlobalUnicast_ShouldBeTrue()
    {
        _rules.IsPublic(IPAddress.Parse("1.1.1.1")).ShouldBeTrue();
        _rules.IsPublic(IPAddress.Parse("2606:4700::1111")).ShouldBeTrue();
    }
}
