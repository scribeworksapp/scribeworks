using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Features.Ai.Setup;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Tests.Ai.Setup;
using ScribeWorks.WebApi.Tests.Setup;
using ScribeWorks.WebApi.Tests.Summaries.Settings;

namespace ScribeWorks.WebApi.Tests.Contracts;

// K6 against its goldens: each response's shape, and each request and error golden read through its C# type. The error goldens
// that need another host (already_set_up, locked_by_environment, and the hidden setup) are checked in that host's tests.
[TestFixture]
public class SetupContractTests : SetupHostFixture
{
    private readonly FakeLlmHandler _llm = new();

    // Quick setup adds a provider and reads its model list, so the "llm" socket answers like OpenRouter.
    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new(base.NamedHandlers) { ["llm"] = _llm };

    [Test]
    public async Task SetupContracts_AdminSetup_ShouldMatch()
    {
        var body = await SetupAsync();

        ContractShape.AssertMatches(body, "setup/admin-setup.json");
        body.ShouldNotBeNull();
    }

    [Test]
    public async Task SetupContracts_SignUp_ShouldMatch()
    {
        using var response = await SetupRoutes.GetSignUpAsync(Client);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await SetupRoutes.BodyAsync(response), "identity/sign-up-settings.json");
    }

    [Test]
    public async Task SetupContracts_SignUpRequest_ShouldRoundTripAndBeAccepted()
    {
        ContractErrors.RoundTrip<SignUpSettingsRequest>("identity/sign-up-settings-request.json");

        using var response = await Client.PutAsJsonAsync("/api/admin/sign-up", Golden.Load("identity/sign-up-settings-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await SetupRoutes.BodyAsync(response), "identity/sign-up-settings.json");
    }

    [Test]
    public async Task SetupContracts_QuickSetup_ShouldMatch()
    {
        ContractErrors.RoundTrip<QuickSetupRequest>("ai/quick-setup-request.json");
        QuickSetupStubs.RespondOpenRouter(_llm);

        using var response = await Client.PostAsJsonAsync("/api/settings/ai/quick-setup", Golden.Load("ai/quick-setup-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await SetupRoutes.BodyAsync(response);
        ContractShape.AssertMatches(body, "ai/quick-setup.json");
        body["cleanup"]!["providerId"]!.GetValue<string>().ShouldBe(body["provider"]!["id"]!.GetValue<string>());
        ContractErrors.RoundTrip<QuickSetupView>("ai/quick-setup.json");
    }

    [TestCase("invalid_mode", "mode")]
    [TestCase("invalid_domain", "allowedDomains")]
    [TestCase("key_refused", "apiKey")]
    [TestCase("unreachable", "baseUrl")]
    [TestCase("invalid_kind", "kind")]
    [TestCase("no_models", null)]
    [TestCase("locked_by_environment", null)]
    [TestCase("already_set_up", null)]
    public void SetupContracts_ErrorGolden_ShouldMatchTheErrorBody(string code, string? field)
    {
        var golden = ContractErrors.RoundTrip<ErrorResponse>($"setup/error-{code}.json");

        golden.Error.ShouldBe(code);
        golden.Field.ShouldBe(field);
    }
}
