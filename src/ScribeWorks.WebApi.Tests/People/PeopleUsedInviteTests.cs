using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Identity.Google;

namespace ScribeWorks.WebApi.Tests.People;

// A used invite leaves the People view. It is used the real way: the invited person signs in through the link.
[TestFixture]
public class PeopleUsedInviteTests : GoogleSignInFixture
{
    [Test]
    public async Task People_WhenInviteAccepted_ShouldNoLongerListIt()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["used@example.test"], "member"))["links"]![0]!;

        await AcceptInviteAsync(link);

        var body = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!;
        var invited = body["invites"]!.AsArray().Select(r => r!["email"]!.GetValue<string>()).ToList();
        var people = body["people"]!.AsArray().Select(p => p!["email"]!.GetValue<string>()).ToList();
        invited.ShouldNotContain("used@example.test");
        people.ShouldContain("used@example.test");
    }
}
