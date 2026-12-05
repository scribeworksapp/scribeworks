using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Contracts;

[TestFixture]
public class SummaryTemplateContractTests : ApiTestFixture
{
    [Test]
    public void TemplatesPageAdmin_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TemplatesPageView>("summary-templates/templates-page-admin.json").ShouldNotBeNull();
    }

    [Test]
    public void TemplatesPageMember_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TemplatesPageView>("summary-templates/templates-page-member.json").ShouldNotBeNull();
    }

    [Test]
    public void Template_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TemplateEditorView>("summary-templates/template.json").ShouldNotBeNull();
    }

    [Test]
    public void TemplateNew_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TemplateEditorView>("summary-templates/template-new.json").ShouldNotBeNull();
    }

    [Test]
    public void TemplateRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SaveTemplateRequest>("summary-templates/template-request.json").ShouldNotBeNull();
    }

    [Test]
    public void TemplateError_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<ErrorResponse>("summary-templates/template-error.json").ShouldNotBeNull();
    }

    [Test]
    public void TryRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TryTemplateRequest>("summary-templates/try-request.json").ShouldNotBeNull();
    }

    [Test]
    public void TryResponse_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TryTemplateResponse>("summary-templates/try-response.json").ShouldNotBeNull();
    }

    [Test]
    public async Task ListTemplates_WhenStubbed_ShouldReturnPageShape()
    {
        var response = await Client.GetAsync("/api/summary-templates");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<JsonNode>();
        ContractShape.AssertMatches(body, "summary-templates/templates-page-admin.json");
        body!["canCreateServer"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task ListTemplates_WhenMember_ShouldReturnMemberShape()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("templates-member@example.test"));

        var body = await member.GetFromJsonAsync<JsonNode>("/api/summary-templates");

        ContractShape.AssertMatches(body, "summary-templates/templates-page-member.json");
        body!["canCreateServer"]!.GetValue<bool>().ShouldBeFalse();
        body["server"]!.AsArray().ShouldAllBe(row => !row!["canEdit"]!.GetValue<bool>());
    }

    [Test]
    public async Task ListTemplates_WhenAnonymous_ShouldReturn401()
    {
        (await AnonymousClient.GetAsync("/api/summary-templates")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task NewTemplate_WhenStubbed_ShouldReturnBlankEditor()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>("/api/summary-templates/new");

        ContractShape.AssertMatches(body, "summary-templates/template-new.json");
        body!["id"].ShouldBeNull();
    }

    [Test]
    public async Task GetTemplate_WhenStubbed_ShouldReturnEditorShape()
    {
        var body = await Client.GetFromJsonAsync<JsonNode>($"/api/summary-templates/{Guid.NewGuid()}");

        body.ShouldNotBeNull();
        ContractShape.AssertMatches(body, "summary-templates/template.json");
    }

    [Test]
    public async Task CreateTemplate_WhenStubbed_ShouldReturn201WithEditorShape()
    {
        var response = await Client.PostAsJsonAsync("/api/summary-templates", Golden.Load("summary-templates/template-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "summary-templates/template.json");
    }

    [Test]
    public async Task UpdateResetDuplicateDelete_WhenStubbed_ShouldReturnTheirShapes()
    {
        var id = Guid.NewGuid();

        var update = await Client.PutAsJsonAsync($"/api/summary-templates/{id}", Golden.Load("summary-templates/template-request.json"));
        var reset = await Client.PostAsync($"/api/summary-templates/{id}/reset", null);
        var duplicate = await Client.PostAsync($"/api/summary-templates/{id}/duplicate", null);
        var delete = await Client.DeleteAsync($"/api/summary-templates/{id}");

        update.StatusCode.ShouldBe(HttpStatusCode.OK);
        reset.StatusCode.ShouldBe(HttpStatusCode.OK);
        duplicate.StatusCode.ShouldBe(HttpStatusCode.Created);
        delete.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        ContractShape.AssertMatches(await update.Content.ReadFromJsonAsync<JsonNode>(), "summary-templates/template.json");
        ContractShape.AssertMatches(await duplicate.Content.ReadFromJsonAsync<JsonNode>(), "summary-templates/template.json");
    }

    [Test]
    public async Task TryTemplate_WhenStubbed_ShouldReturnSectionsShape()
    {
        var response = await Client.PostAsJsonAsync("/api/summary-templates/try", Golden.Load("summary-templates/try-request.json"));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await response.Content.ReadFromJsonAsync<JsonNode>(), "summary-templates/try-response.json");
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
