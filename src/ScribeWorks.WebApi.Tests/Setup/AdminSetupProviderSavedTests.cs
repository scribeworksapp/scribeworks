using System.Net;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Setup;

// An admin added a provider and picked no model for any task: it still counts as configured, and Who can join stays.
[TestFixture]
public class AdminSetupProviderSavedTests : SetupHostFixture
{
    [OneTimeSetUp]
    public async Task AddProvider() => await new AiKit(Factory.Services, Clock).ProviderAsync(p => p.Name = "OpenRouter");

    [Test]
    public async Task AdminSetup_WhenProviderSaved_KeepsWhoCanJoinAndNamesTheProvider()
    {
        var body = await SetupAsync();

        body["aiProvider"]!["show"]!.GetValue<bool>().ShouldBeFalse();
        body["aiProvider"]!["reason"]!.GetValue<string>().ShouldBe("configured");
        body["aiProvider"]!["providerName"]!.GetValue<string>().ShouldBe("OpenRouter");
        body["whoCanJoin"]!["show"]!.GetValue<bool>().ShouldBeTrue();
        body["whoCanJoin"]!["reason"].ShouldBeNull();
    }

    [Test]
    public async Task QuickSetup_WhenProviderExists_Is409()
    {
        using var response = await SetupRoutes.QuickSetupAsync(Client, "openrouter", "example-key-3f9a", null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        await ContractErrors.AssertShapeAsync(response, "setup/error-already_set_up.json");
    }
}
