using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Setup;

// Sign-in through a proxy: Who can join is not a Google matter, so the phone leaves it out of Settings too.
[TestFixture]
public class AdminSetupProxyTests : ProxyApiFixture
{
    [OneTimeSetUp]
    public async Task AddProvider() => await new AiKit(Factory.Services, Clock).ProviderAsync(p => p.Name = "OpenRouter");

    [Test]
    public async Task AdminSetup_WhenProxySignIn_SaysNotGoogle()
    {
        var body = await SetupRoutes.SetupAsync(Client);

        ContractShape.AssertMatches(body, "setup/admin-setup-hidden.json");
        body["whoCanJoin"]!["show"]!.GetValue<bool>().ShouldBeFalse();
        body["whoCanJoin"]!["reason"]!.GetValue<string>().ShouldBe("not_google");
        body["aiProvider"]!["providerName"]!.GetValue<string>().ShouldBe("OpenRouter");
    }
}
