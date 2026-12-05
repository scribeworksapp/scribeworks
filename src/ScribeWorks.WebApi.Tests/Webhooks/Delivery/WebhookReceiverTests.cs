using System.Net;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks.Delivery;

[TestFixture]
public class WebhookReceiverTests : WebhooksFixture
{
    private const string URL = "https://receiver.example.test/hook";

    [TestCase(WebhookHttp.PERSONAL_CLIENT)]
    [TestCase(WebhookHttp.SERVER_CLIENT)]
    public async Task Receiver_WhenPostedToThroughTheNamedClient_ShouldCaptureTheRequest(string clientName)
    {
        using var client = Factory.Services.GetRequiredService<IHttpClientFactory>().CreateClient(clientName);
        client.DefaultRequestHeaders.Add("webhook-id", "msg_1");

        var response = await client.PostAsync(URL, new StringContent("{\"a\":1}", System.Text.Encoding.UTF8, "application/json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        await Receiver.WaitForAsync(1);
        var request = Receiver.Requests[^1];
        request.Url.ShouldBe(URL);
        request.Method.ShouldBe("POST");
        request.Body.ShouldBe("{\"a\":1}");
        request.Headers["webhook-id"].ShouldBe("msg_1");
        request.Headers["content-type"].ShouldStartWith("application/json");
    }

    [Test]
    public async Task Receiver_WhenRepliesAreQueued_ShouldAnswerInOrderThenDefaultTo200()
    {
        using var client = Factory.Services.GetRequiredService<IHttpClientFactory>().CreateClient(WebhookHttp.PERSONAL_CLIENT);
        const string url = "https://scripted.example.test/hook";
        Receiver.Reply(url, HttpStatusCode.InternalServerError, "boom");
        Receiver.Fail(url, new HttpRequestException("connection refused"));

        var first = await client.PostAsync(url, new StringContent(""));
        var second = await Should.ThrowAsync<HttpRequestException>(() => client.PostAsync(url, new StringContent("")));
        var third = await client.PostAsync(url, new StringContent(""));

        first.StatusCode.ShouldBe(HttpStatusCode.InternalServerError);
        (await first.Content.ReadAsStringAsync()).ShouldBe("boom");
        second.Message.ShouldBe("connection refused");
        third.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Hosts_WhenNotMapped_ShouldResolveToAPublicAddress()
    {
        var hosts = Factory.Services.GetRequiredService<IHostAddresses>();

        var addresses = await hosts.ResolveAsync("anything.example.test");

        addresses.ShouldBe([FakeHostAddresses.PUBLIC_ADDRESS]);
        Factory.Services.GetRequiredService<IAddressRules>().IsPublic(addresses[0]).ShouldBeTrue();
    }
}
