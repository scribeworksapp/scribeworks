using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Tests.Live.Journeys;

// People and their accounts end to end (contract L1): a new person signing up reaches the admins as peopleChanged, and an
// admin's approve or reject reaches the person as accountChanged and the admins as peopleChanged. Over WebSockets and long
// polling.
[TestFixture(HttpTransportType.WebSockets)]
[TestFixture(HttpTransportType.LongPolling)]
public sealed class PeopleJourneyTests(HttpTransportType transport) : ApiTestFixture
{
    private const string PEOPLE = "/api/admin/people";

    [Test]
    public async Task Approve_WhenPending_ShouldSendAccountChangedToThePersonAndPeopleChangedToAdmins()
    {
        var email = await TestUsers.PendingAsync("journey-approve@example.test");
        await using var admin = await HubReceiver.StartAsync(Factory, await TestUsers.AdminAsync(), transport);
        await using var pending = await HubReceiver.StartAsync(Factory, email, transport);

        (await Client.PostAsync($"{PEOPLE}/{await IdOfAsync(email)}/approve", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await pending.NextAsync()).GetProperty("type").GetString().ShouldBe("accountChanged");
        (await admin.NextAsync()).GetProperty("type").GetString().ShouldBe("peopleChanged");
    }

    [Test]
    public async Task Reject_WhenPending_ShouldSendAccountChanged()
    {
        var email = await TestUsers.PendingAsync("journey-reject@example.test");
        await using var admin = await HubReceiver.StartAsync(Factory, await TestUsers.AdminAsync(), transport);
        await using var pending = await HubReceiver.StartAsync(Factory, email, transport);

        (await Client.PostAsync($"{PEOPLE}/{await IdOfAsync(email)}/reject", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await pending.NextAsync()).GetProperty("type").GetString().ShouldBe("accountChanged");
        (await admin.NextAsync()).GetProperty("type").GetString().ShouldBe("peopleChanged");
    }

    [Test]
    public async Task SignUp_WhenNewPerson_ShouldSendPeopleChangedToAdmins()
    {
        await using var admin = await HubReceiver.StartAsync(Factory, await TestUsers.AdminAsync(), transport);
        using var newcomer = ClientFor("journey-newcomer@example.test");

        (await newcomer.GetFromJsonAsync<JsonNode>("/api/me"))!["state"]!.GetValue<string>().ShouldBe("pending");

        (await admin.NextAsync()).GetProperty("type").GetString().ShouldBe("peopleChanged");
    }

    [Test]
    public async Task SignUp_WhenTheSamePendingPersonSignsInAgain_ShouldNotSendPeopleChanged()
    {
        using (var first = ClientFor("journey-again@example.test"))
        {
            (await first.GetAsync("/api/me")).StatusCode.ShouldBe(HttpStatusCode.OK);
        }
        var other = await TestUsers.PendingAsync("journey-other@example.test");
        await using var admin = await HubReceiver.StartAsync(Factory, await TestUsers.AdminAsync(), transport);

        using (var again = ClientFor("journey-again@example.test"))
        {
            (await again.GetAsync("/api/me")).StatusCode.ShouldBe(HttpStatusCode.OK);
        }
        (await Client.PostAsync($"{PEOPLE}/{await IdOfAsync(other)}/approve", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        // A marker after the approve, so a frame the second sign-in wrongly sent shows up in front of it.
        await Factory.Services.GetRequiredService<ILiveEvents>().ToAdminsAsync(new AccountChanged());

        (await admin.NextAsync()).GetProperty("type").GetString().ShouldBe("peopleChanged");
        (await admin.NextAsync()).GetProperty("type").GetString().ShouldBe("accountChanged");
    }

    private async Task<Guid> IdOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;
        var row = body["people"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!;
        return Guid.Parse(row["id"]!.GetValue<string>());
    }
}
