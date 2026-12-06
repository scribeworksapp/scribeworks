using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.SignIn;

// GET /api/admin/sign-in/check with no sign-in method at all.
[TestFixture]
public class SignInCheckOffTests : ApiTestFixture
{
    [Test]
    public async Task SignInCheck_WhenModeOff_ShouldSayNoProxy()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in/check");

        body!["checks"]!.AsArray().ShouldBeEmpty();
        body["problem"]!["title"]!.GetValue<string>().ShouldBe("This server doesn't use an identity proxy.");
        body["signedInBy"]!.GetValue<string>().ShouldBe("Your existing session (cookie), so this page still loads");
    }

    [Test]
    public async Task SignInSettings_WhenModeOff_ShouldHaveNoModeInUse()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in");

        body!["mode"]!.GetValue<string>().ShouldBe("off");
        body["proxy"].ShouldBeNull();
        body["google"].ShouldBeNull();
    }
}
