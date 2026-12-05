using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.SummarySettings.Contracts;
using ScribeWorks.WebApi.Tests.Summaries.Settings;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Contracts;

[TestFixture]
public class SummarySettingsContractTests : SummarySettingsFixture
{
    // The endpoint is set up through the environment (as the golden's example is), so every field of the views is filled.
    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [LlmSetup.BASE_URL_KEY] = "https://openrouter.ai/api/v1",
        [LlmSetup.API_KEY_KEY] = "example-key-3f9a",
        [LlmSetup.MODEL_KEY] = "meta-llama/llama-3.1-8b-instruct",
    };

    [Test]
    public void SettingsAdmin_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummarySettingsView>("summary-settings/settings-admin.json").ShouldNotBeNull();
    }

    [Test]
    public void SettingsMember_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SummarySettingsView>("summary-settings/settings-member.json").ShouldNotBeNull();
    }

    [Test]
    public void SettingsRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<UpdateSummarySettingsRequest>("summary-settings/settings-request.json").ShouldNotBeNull();
    }

    [Test]
    public void MineRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<MySummaryDefaultRequest>("summary-settings/mine-request.json").ShouldNotBeNull();
    }

    [Test]
    public void TestConnectionRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TestConnectionRequest>("summary-settings/test-connection-request.json").ShouldNotBeNull();
    }

    [Test]
    public void TestConnectionOk_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TestConnectionResult>("summary-settings/test-connection-ok.json").ShouldNotBeNull();
    }

    [Test]
    public void TestConnectionFailed_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TestConnectionResult>("summary-settings/test-connection-failed.json").ShouldNotBeNull();
    }

    [Test]
    public void BackfillRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<BackfillRequest>("summary-settings/backfill-request.json").ShouldNotBeNull();
    }

    [Test]
    public void BackfillStatus_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<BackfillStatusView>("summary-settings/backfill-status.json").ShouldNotBeNull();
    }

    [Test]
    public void SettingsError_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<ErrorResponse>("summary-settings/settings-error.json").ShouldNotBeNull();
    }

    [Test]
    public async Task GetSettings_WhenAdmin_ShouldReturnAdminShape()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>(SETTINGS);

        ContractShape.AssertMatches(body, "summary-settings/settings-admin.json");
        body!["admin"].ShouldNotBeNull();
    }

    [Test]
    public async Task GetSettings_WhenMember_ShouldReturnMemberShapeWithoutAdminPart()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("settings-member@example.test"));

        var body = await member.GetFromJsonAsync<JsonNode>(SETTINGS);

        ContractShape.AssertMatches(body, "summary-settings/settings-member.json");
        body!["admin"].ShouldBeNull();
        body["isAdmin"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task PutSettings_WhenMember_Should403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("put-settings-member@example.test"));

        var response = await member.PutAsJsonAsync(SETTINGS, Golden.Load("summary-settings/settings-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "summary-settings/settings-error.json");
    }

    [Test]
    public async Task PutSettings_WhenAdmin_ShouldReturnAdminShape()
    {
        var response = await Client.PutAsJsonAsync(SETTINGS, Golden.Load("summary-settings/settings-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "summary-settings/settings-admin.json");
    }

    [Test]
    public async Task PutMine_WhenMember_ShouldReturnMemberShape()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("put-mine-member@example.test"));

        // The golden's template id is an example; the request is the golden's shape with a template this host has.
        var request = Golden.Load("summary-settings/mine-request.json").AsObject();
        request["templateId"] = MeetingId;

        var response = await member.PutAsJsonAsync($"{SETTINGS}/mine", request);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "summary-settings/settings-member.json");
    }

    [Test]
    public async Task TestAndBackfill_WhenMember_Should403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("test-backfill-member@example.test"));

        var test = await member.PostAsJsonAsync($"{SETTINGS}/test", Golden.Load("summary-settings/test-connection-request.json"));
        var backfill = await member.PostAsJsonAsync($"{SETTINGS}/backfill", Golden.Load("summary-settings/backfill-request.json"));

        test.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        backfill.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task TestConnection_WhenAdmin_ShouldReturnResultShape()
    {
        Llm.RespondOk("meta-llama/llama-3.1-8b-instruct");
        var response = await Client.PostAsJsonAsync($"{SETTINGS}/test", Golden.Load("summary-settings/test-connection-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "summary-settings/test-connection-ok.json");
    }

    [Test]
    public async Task Backfill_WhenAdmin_ShouldReturnStatusShape()
    {
        var response = await Client.PostAsJsonAsync($"{SETTINGS}/backfill", Golden.Load("summary-settings/backfill-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "summary-settings/backfill-status.json");
    }

    [Test]
    public async Task Backfill_WhenActionUnknown_ShouldReturn400()
    {
        var response = await Client.PostAsJsonAsync($"{SETTINGS}/backfill", new { action = "pause" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    private static JsonNode? RoundTrip<T>(string goldenPath)
        where T : class
    {
        var record = Golden.Load(goldenPath).Deserialize<T>(JsonSerializerOptions.Web);
        record.ShouldNotBeNull();
        var actual = JsonSerializer.SerializeToNode(record, JsonSerializerOptions.Web);
        ContractShape.AssertMatches(actual, goldenPath);
        return actual;
    }
}
