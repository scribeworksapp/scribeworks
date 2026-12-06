using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests.Invites;

// With no public url, a re-issued link follows the request's own origin, as a created one does.
[TestFixture]
public class InviteReissueRequestOriginTests : ApiTestFixture
{
    [Test]
    public async Task Reissue_WhenNoPublicUrl_ShouldUseTheRequestOriginInTheLink()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["reissue-origin@example.test"], "member"))["links"]![0]!;

        using var response = await Client.PostAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}/link", null);

        var reissued = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        reissued["url"]!.GetValue<string>().ShouldStartWith($"{Client.BaseAddress!.GetLeftPart(UriPartial.Authority)}/invite/");
    }
}
