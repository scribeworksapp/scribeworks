using System.Net;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks.Delivery;

[TestFixture]
public class PublicOnlyConnectTests
{
    [Test]
    public async Task Connect_WhenTheNameNowResolvesPrivate_ShouldRefuse()
    {
        var hosts = new FakeHostAddresses();
        hosts.Map("moved.example.test", "10.0.0.7");
        var connect = new PublicOnlyConnect(hosts, new AddressRules(hosts));

        var error = await Should.ThrowAsync<HttpRequestException>(
            async () => await connect.ConnectAsync(new DnsEndPoint("moved.example.test", 443), CancellationToken.None));

        error.Message.ShouldBe("That address is on a private network.");
    }

    [Test]
    public async Task Connect_WhenOneAddressIsPrivate_ShouldRefuse()
    {
        var hosts = new FakeHostAddresses();
        hosts.Map("mixed.example.test", "93.184.216.34", "127.0.0.1");
        var connect = new PublicOnlyConnect(hosts, new AddressRules(hosts));

        await Should.ThrowAsync<HttpRequestException>(
            async () => await connect.ConnectAsync(new DnsEndPoint("mixed.example.test", 443), CancellationToken.None));
    }
}
