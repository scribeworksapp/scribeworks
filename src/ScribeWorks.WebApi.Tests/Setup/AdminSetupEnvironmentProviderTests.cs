using System.Net;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Setup;

// The SCRIBEWORKS_LLM_* variables set a provider: the step is left out, and quick setup has nothing to add.
[TestFixture]
public class AdminSetupEnvironmentProviderTests : SetupHostFixture
{
    protected override Dictionary<string, string?> MoreConfig => new() { [LlmSetup.BASE_URL_KEY] = "http://localhost:1/v1" };

    [Test]
    public async Task AdminSetup_WhenEnvironmentProvider_HidesAiStep()
    {
        var body = await SetupAsync();

        body["aiProvider"]!["show"]!.GetValue<bool>().ShouldBeFalse();
        body["aiProvider"]!["reason"]!.GetValue<string>().ShouldBe("environment");
        body["aiProvider"]!["providerName"]!.GetValue<string>().ShouldBe("From environment");
        body["whoCanJoin"]!["show"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task QuickSetup_WhenEnvironmentProvider_Is409()
    {
        using var response = await SetupRoutes.QuickSetupAsync(Client, "local", null, "http://localhost:11434");

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        await ContractErrors.AssertShapeAsync(response, "setup/error-already_set_up.json");
    }
}
