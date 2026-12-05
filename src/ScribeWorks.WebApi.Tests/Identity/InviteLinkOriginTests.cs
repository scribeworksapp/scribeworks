using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests.Identity;

// C2: an invite's url uses SCRIBEWORKS_PUBLIC_URL when the server has one.
[TestFixture]
public class InviteLinkOriginTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new() { ["SCRIBEWORKS_PUBLIC_URL"] = "https://scribe.acme.example/" };

    [Test]
    public async Task Invite_WhenPublicUrlSet_ShouldUseItInTheLink()
    {
        var body = await InviteHelpers.CreateInviteAsync(Client, ["public-url@example.test"], "member");

        body["links"]![0]!["url"]!.GetValue<string>().ShouldStartWith("https://scribe.acme.example/invite/");
    }
}
