using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Tests.Dtos;

namespace ScribeWorks.WebApi.Tests;

// The three policies, through probe routes: ping (default gate = Approved), signed-in and admin.
[TestFixture]
public class PolicyTests : ApiTestFixture
{
    [Test]
    public async Task ApprovedPolicy_WhenPending_ShouldReturn403PendingApproval()
    {
        using var client = ClientFor(await TestUsers.PendingAsync("pending@example.test"));

        var response = await client.GetAsync("/api/probes/ping");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await ErrorOf(response)).ShouldBe("pending_approval");
    }

    [Test]
    public async Task ApprovedPolicy_WhenRejected_ShouldReturn403Rejected()
    {
        using var client = ClientFor(await TestUsers.RejectedAsync("rejected@example.test"));

        var response = await client.GetAsync("/api/probes/ping");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await ErrorOf(response)).ShouldBe("rejected");
    }

    [Test]
    public async Task ApprovedPolicy_WhenAnonymous_ShouldReturn401()
    {
        var response = await AnonymousClient.GetAsync("/api/probes/ping");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task ApprovedPolicy_WhenApproved_ShouldAllow()
    {
        using var client = ClientFor(await TestUsers.ApprovedAsync("approved@example.test"));

        var response = await client.GetAsync("/api/probes/ping");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task SignedInPolicy_WhenPending_ShouldAllow()
    {
        using var client = ClientFor(await TestUsers.PendingAsync("pending-signed-in@example.test"));

        var response = await client.GetAsync("/api/probes/signed-in");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task SignedInPolicy_WhenAnonymous_ShouldReturn401()
    {
        var response = await AnonymousClient.GetAsync("/api/probes/signed-in");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task AdminPolicy_WhenApprovedNonAdmin_ShouldReturn403()
    {
        using var client = ClientFor(await TestUsers.ApprovedAsync("not-admin@example.test"));

        var response = await client.GetAsync("/api/probes/admin");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task AdminPolicy_WhenPending_ShouldReturn403PendingApproval()
    {
        using var client = ClientFor(await TestUsers.PendingAsync("pending-admin-route@example.test"));

        var response = await client.GetAsync("/api/probes/admin");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await ErrorOf(response)).ShouldBe("pending_approval");
    }

    [Test]
    public async Task AdminPolicy_WhenAdmin_ShouldAllow()
    {
        var response = await Client.GetAsync("/api/probes/admin");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    private static async Task<string> ErrorOf(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error;
}
