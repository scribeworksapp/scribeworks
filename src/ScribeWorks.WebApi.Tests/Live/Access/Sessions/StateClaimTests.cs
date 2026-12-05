using System.Net;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// LiveHubPolicy admits only an Approved or Pending person: a signed-in principal with no state claim is refused at negotiate,
// not let through as "not rejected".
public sealed class StateClaimTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => NoStateAuthHandler.AddTo;

    [Test]
    public async Task Connect_WhenStateClaimMissing_ShouldBe403()
    {
        using var client = Factory.CreateClient();
        client.DefaultRequestHeaders.Add(NoStateAuthHandler.HEADER, "yes");

        var negotiate = await client.PostAsync(LiveHub.PATH + "/negotiate?negotiateVersion=1", null);

        negotiate.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }
}
