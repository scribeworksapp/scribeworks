using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Live.Journeys;

// A live update is best effort: a send that throws must not fail the request that caused it. ILiveEvents is swapped for one
// that always throws.
[TestFixture]
public sealed class FailedLiveSendTests : DeviceSignInFixture
{
    private const string PEOPLE = "/api/admin/people";

    protected override Action<IServiceCollection>? ConfigureTestServices
        => services => services.AddSingleton<ILiveEvents, ThrowingLiveEvents>();

    [Test]
    public async Task Approve_WhenTheLiveSendFails_ShouldStillAnswerNoContent()
    {
        var email = await TestUsers.PendingAsync("failed-send-approve@example.test");
        var body = (await Client.GetFromJsonAsync<JsonNode>(PEOPLE))!;
        var id = body["people"]!.AsArray().Single(r => r!["email"]!.GetValue<string>() == email)!["id"]!.GetValue<string>();

        (await Client.PostAsync($"{PEOPLE}/{id}/approve", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Test]
    public async Task DeviceEnd_WhenTheLiveSendFails_ShouldStillAnswerNoContentFromWebAndPhone()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("failed-send-end@example.test"));
        var first = await SignInPhoneAsync(person);
        var second = await SignInPhoneAsync(person);
        using var phone = PhoneWith(SecretOf(second));

        (await person.DeleteAsync($"/api/auth/device-sessions/{SessionIdOf(first)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await phone.DeleteAsync("/api/auth/device-sessions/current")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }
}
