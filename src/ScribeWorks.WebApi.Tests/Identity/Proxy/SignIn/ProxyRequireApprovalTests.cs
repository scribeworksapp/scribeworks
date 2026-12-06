using System.Net.Http.Json;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Dtos;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.SignIn;

// D1's alternative: SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL=true makes a new proxy person wait (S18).
[TestFixture]
public class ProxyRequireApprovalTests : ProxyApiFixture
{
    protected override Dictionary<string, string?> MoreConfig => new() { [ProxySignInSettings.REQUIRE_APPROVAL_KEY] = "true" };

    [Test]
    public async Task Proxy_WhenRequireApproval_ShouldCreatePendingAccount()
    {
        using var client = ProxyClient("waits@example.test", "Wendy");

        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        me.SignedIn.ShouldBeTrue();
        me.State.ShouldBe("pending");
    }

    [Test]
    public async Task Proxy_WhenRequireApprovalAndBootstrapAdmin_ShouldStillBeApprovedAdmin()
    {
        using var client = ProxyClient(ADMIN_EMAIL);

        var me = (await client.GetFromJsonAsync<MeDto>("/api/me"))!;

        me.State.ShouldBe("approved");
        me.IsAdmin.ShouldBeTrue();
    }
}
