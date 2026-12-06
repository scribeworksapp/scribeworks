using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests.Invites;

// The same rule as InviteLinkOriginTests, for a re-issued link.
[TestFixture]
public class InviteReissueOriginTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new() { ["SCRIBEWORKS_PUBLIC_URL"] = "https://scribe.acme.example/" };

    [Test]
    public async Task Reissue_WhenPublicUrlSet_ShouldUseItInTheLink()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["reissue-public@example.test"], "member"))["links"]![0]!;

        using var response = await Client.PostAsync($"/api/admin/invites/{link["inviteId"]!.GetValue<string>()}/link", null);

        var reissued = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        reissued["url"]!.GetValue<string>().ShouldStartWith("https://scribe.acme.example/invite/");
    }
}
