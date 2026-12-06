using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.CleanupSettings.Contracts;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Contracts;

// C-S1 over the stub service: shapes from the goldens, the field errors for real. The settings lane (S5) keeps these tests and
// makes the service real.
[TestFixture]
public class CleanupSettingsContractTests : CleanupFixture
{
    private const string SETTINGS = "/api/settings/cleanup";

    [Test]
    public async Task GetCleanupSettings_ForMemberAndAdmin_ShouldMatchTheirGoldens()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("cleanup-settings-member@example.test"));

        var asMember = await member.GetFromJsonAsync<JsonNode>(SETTINGS);
        var asAdmin = await Client.GetFromJsonAsync<JsonNode>(SETTINGS);

        ContractShape.AssertMatches(asMember, "cleanup-settings/member.json");
        ContractShape.AssertMatches(asAdmin, "cleanup-settings/admin.json");
        asMember!["model"]!["canEdit"]!.GetValue<bool>().ShouldBeFalse();
        asAdmin!["model"]!["canEdit"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task PutCleanupSettings_ShouldReturnTheView()
    {
        var response = await Client.PutAsJsonAsync(SETTINGS, Golden.Load("cleanup-settings/request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "cleanup-settings/admin.json");
    }

    [Test]
    public async Task PutCleanupSettings_WhenModeIsUnknown_ShouldReturnAFieldError()
    {
        var request = Golden.Load("cleanup-settings/request.json");
        request["defaultMode"] = "dramatic";

        var response = await Client.PutAsJsonAsync(SETTINGS, request);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "cleanup-settings/error-field.json", "defaultMode");
    }

    [Test]
    public async Task PutCleanupSettings_WhenOpenInIsUnknown_ShouldReturnAFieldError()
    {
        var request = Golden.Load("cleanup-settings/request.json");
        request["openIn"] = "both";

        var response = await Client.PutAsJsonAsync(SETTINGS, request);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ContractErrors.AssertShapeAsync(response, "cleanup-settings/error-field.json", "openIn");
    }

    [TestCase("cleanup-settings/member.json")]
    [TestCase("cleanup-settings/admin.json")]
    [TestCase("cleanup-settings/not-set-up.json")]
    public void Views_WhenRoundTripped_ShouldMatchTheirGolden(string golden)
    {
        ContractErrors.RoundTrip<CleanupSettingsView>(golden).ShouldNotBeNull();
    }

    [Test]
    public void Request_WhenRoundTripped_ShouldMatchItsGolden()
    {
        ContractErrors.RoundTrip<UpdateCleanupSettingsRequest>("cleanup-settings/request.json").ShouldNotBeNull();
    }
}
