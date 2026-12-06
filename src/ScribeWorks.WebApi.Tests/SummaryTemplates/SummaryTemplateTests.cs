using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.SummaryTemplates;

[TestFixture]
public class SummaryTemplateTests : TemplatesFixture
{
    private HttpClient _member = null!;

    [OneTimeSetUp]
    public async Task SignInMember() => _member = ClientFor(await TestUsers.ApprovedAsync("templates-member@example.test"));

    [OneTimeTearDown]
    public void DisposeMember() => _member.Dispose();

    [Test]
    public async Task Create_WhenMemberAsksForServer_ShouldMakePersonal()
    {
        var created = await CreateTemplateAsync(_member, SaveBody("Member's debrief", scope: "server"));

        created["scope"]!.GetValue<string>().ShouldBe("personal");
        created["kind"]!.GetValue<string>().ShouldBe("personal");
        var page = (await Client.GetFromJsonAsync<JsonNode>(TEMPLATES))!;
        page["server"]!.AsArray().ShouldNotContain(r => r!["name"]!.GetValue<string>() == "Member's debrief");
        page["yours"]!.AsArray().ShouldNotContain(r => r!["name"]!.GetValue<string>() == "Member's debrief");
    }

    [Test]
    public async Task Create_WhenAdminAsksForServer_ShouldMakeServerTemplateEveryoneSees()
    {
        var created = await CreateTemplateAsync(Client, SaveBody("Customer call", scope: "server"));

        created["kind"]!.GetValue<string>().ShouldBe("server");
        created["canDelete"]!.GetValue<bool>().ShouldBeTrue();
        ContractShape.AssertMatches(created, "summary-templates/template.json");
        var memberPage = (await _member.GetFromJsonAsync<JsonNode>(TEMPLATES))!;
        var row = memberPage["server"]!.AsArray().Single(r => r!["name"]!.GetValue<string>() == "Customer call")!;
        row["canEdit"]!.GetValue<bool>().ShouldBeFalse();
        row["canDuplicate"]!.GetValue<bool>().ShouldBeTrue();
        row["sectionsLabel"]!.GetValue<string>().ShouldBe("Overview · Their problems");
    }

    [Test]
    public async Task Update_WhenOwnerEditsPersonal_ShouldSaveAndBumpVersion()
    {
        var created = await CreateTemplateAsync(_member, SaveBody("Notes to edit"));
        var id = created["id"]!.GetValue<Guid>();

        var response = await _member.PutAsJsonAsync($"{TEMPLATES}/{id}", SaveBody("Notes edited", headings: ["Summary", "To-dos", "Questions"]));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyOf(response);
        body["name"]!.GetValue<string>().ShouldBe("Notes edited");
        body["version"]!.GetValue<int>().ShouldBe(2);
        body["sections"]!.AsArray().Select(s => s!["heading"]!.GetValue<string>()).ShouldBe(["Summary", "To-dos", "Questions"]);
    }

    [Test]
    public async Task Update_WhenMemberEditsServerTemplate_Should403()
    {
        var id = await ServerIdAsync(_member, "Meeting");

        var response = await _member.PutAsJsonAsync($"{TEMPLATES}/{id}", SaveBody("Meeting"));

        // SCR-155 D1: there is no 403; a template a person can see but may not change is a 409.
        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await _member.GetFromJsonAsync<JsonNode>($"{TEMPLATES}/{id}"))!["version"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task Get_WhenOtherPersonsPersonalTemplate_Should404()
    {
        var mine = await CreateTemplateAsync(_member, SaveBody("Private notes"));

        var response = await Client.GetAsync($"{TEMPLATES}/{mine["id"]!.GetValue<Guid>()}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Delete_WhenBuiltIn_Should400()
    {
        var id = await ServerIdAsync(Client, "General");

        var response = await Client.DeleteAsync($"{TEMPLATES}/{id}");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await Client.GetAsync($"{TEMPLATES}/{id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Delete_WhenOwnPersonal_ShouldRemoveIt()
    {
        var id = (await CreateTemplateAsync(_member, SaveBody("Throwaway")))["id"]!.GetValue<Guid>();

        (await _member.DeleteAsync($"{TEMPLATES}/{id}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await _member.GetAsync($"{TEMPLATES}/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Delete_WhenMemberDeletesServerTemplate_ShouldConflict()
    {
        var id = (await CreateTemplateAsync(Client, SaveBody("Admin only", scope: "server")))["id"]!.GetValue<Guid>();

        (await _member.DeleteAsync($"{TEMPLATES}/{id}")).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Reset_WhenChanged_ShouldRestoreCodeText()
    {
        var interview = BuiltInTemplates.All.Single(t => t.Key == BuiltInTemplates.INTERVIEW);
        var id = await ServerIdAsync(Client, "Interview");
        var edited = await Client.PutAsJsonAsync($"{TEMPLATES}/{id}", SaveBody("Interview", scope: "server", headings: ["Gist"], instructions: "Be terse."));
        var afterEdit = await BodyOf(edited);
        afterEdit["changed"]!.GetValue<bool>().ShouldBeTrue();
        afterEdit["canReset"]!.GetValue<bool>().ShouldBeTrue();

        var response = await Client.PostAsync($"{TEMPLATES}/{id}/reset", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyOf(response);
        body["changed"]!.GetValue<bool>().ShouldBeFalse();
        body["canReset"]!.GetValue<bool>().ShouldBeFalse();
        body["instructions"]!.GetValue<string>().ShouldBe(interview.Instructions);
        body["whenToUse"]!.GetValue<string>().ShouldBe(interview.WhenToUse);
        body["sections"]!.AsArray().Select(s => s!["heading"]!.GetValue<string>()).ShouldBe(interview.Sections.Select(s => s.Heading));
        body["version"]!.GetValue<int>().ShouldBe(3);
    }

    [Test]
    public async Task Reset_WhenMemberResets_ShouldConflict()
    {
        var id = await ServerIdAsync(_member, "Lecture");

        (await _member.PostAsync($"{TEMPLATES}/{id}/reset", null)).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Reset_WhenNotBuiltIn_ShouldConflict()
    {
        var id = (await CreateTemplateAsync(_member, SaveBody("Not a built-in")))["id"]!.GetValue<Guid>();

        (await _member.PostAsync($"{TEMPLATES}/{id}/reset", null)).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }

    [Test]
    public async Task Duplicate_WhenMemberDuplicatesServerTemplate_ShouldMakePersonalCopy()
    {
        var id = await ServerIdAsync(_member, "1:1");

        var response = await _member.PostAsync($"{TEMPLATES}/{id}/duplicate", null);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var copy = await BodyOf(response);
        copy["kind"]!.GetValue<string>().ShouldBe("personal");
        copy["id"]!.GetValue<Guid>().ShouldNotBe(id);
        copy["canEdit"]!.GetValue<bool>().ShouldBeTrue();
        copy["sections"]!.AsArray().Count.ShouldBe(5);
        var yours = (await _member.GetFromJsonAsync<JsonNode>(TEMPLATES))!["yours"]!.AsArray();
        yours.ShouldContain(r => r!["id"]!.GetValue<Guid>() == copy["id"]!.GetValue<Guid>());
        yours.Single(r => r!["id"]!.GetValue<Guid>() == copy["id"]!.GetValue<Guid>())!["duplicatedFromName"]!.GetValue<string>().ShouldBe("1:1");
    }

    [Test]
    public async Task Create_WhenNameEmpty_Should400WithFieldName()
    {
        var response = await Client.PostAsJsonAsync(TEMPLATES, SaveBody(name: ""));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = await BodyOf(response);
        body["field"]!.GetValue<string>().ShouldBe("name");
        ContractShape.AssertMatches(body, "summary-templates/template-error.json");
    }

    [Test]
    public async Task Create_WhenRulesBroken_Should400WithTheirFields()
    {
        var twelve = Enumerable.Range(1, 12).Select(i => $"S{i}").ToArray();
        var thirteen = Enumerable.Range(1, 13).Select(i => $"S{i}").ToArray();

        await ShouldRefuseAsync(SaveBody(name: new string('n', 61)), "name");
        await ShouldRefuseAsync(SaveBody(headings: []), "sections");
        await ShouldRefuseAsync(SaveBody(headings: ["Same", "same"]), "sections");
        await ShouldRefuseAsync(SaveBody(headings: thirteen), "sections");
        await ShouldRefuseAsync(SaveBody(instructions: new string('x', 4001)), "instructions");
        await ShouldRefuseAsync(SaveBody(whenToUse: " "), "whenToUse");
        await ShouldRefuseAsync(SaveBody(scope: "everyone"), "scope");
        (await Client.PostAsJsonAsync(TEMPLATES, SaveBody("Twelve sections", headings: twelve, instructions: new string('x', 4000)))).StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task New_WhenMember_ShouldNotOfferScope()
    {
        var member = await _member.GetFromJsonAsync<JsonNode>($"{TEMPLATES}/new");
        var admin = await Client.GetFromJsonAsync<JsonNode>($"{TEMPLATES}/new");

        member!["canChooseScope"]!.GetValue<bool>().ShouldBeFalse();
        member["scope"]!.GetValue<string>().ShouldBe("personal");
        member["id"].ShouldBeNull();
        admin!["canChooseScope"]!.GetValue<bool>().ShouldBeTrue();
        ContractShape.AssertMatches(member, "summary-templates/template-new.json");
    }

    [Test]
    public async Task List_WhenMember_ShouldMatchMemberShapeAndOfferNoServerCreate()
    {
        await DuplicateAsync(_member, "Interview");
        var body = (await _member.GetFromJsonAsync<JsonNode>(TEMPLATES))!;

        ContractShape.AssertMatches(OnlyCopiesInYours(body), "summary-templates/templates-page-member.json");
        body["canCreateServer"]!.GetValue<bool>().ShouldBeFalse();
        body["server"]!.AsArray().ShouldAllBe(row => !row!["canEdit"]!.GetValue<bool>());
    }

    [Test]
    public async Task List_WhenAdmin_ShouldMatchAdminShape()
    {
        await DuplicateAsync(Client, "Interview");
        var body = (await Client.GetFromJsonAsync<JsonNode>(TEMPLATES))!;

        ContractShape.AssertMatches(OnlyCopiesInYours(body), "summary-templates/templates-page-admin.json");
        body["canCreateServer"]!.GetValue<bool>().ShouldBeTrue();
        body["server"]!.AsArray().Take(6).ShouldAllBe(row => row!["kind"]!.GetValue<string>() == "builtIn" && row["canEdit"]!.GetValue<bool>() && !row["canDelete"]!.GetValue<bool>());
    }

    [Test]
    public async Task List_WhenAnonymous_ShouldReturn401()
    {
        (await AnonymousClient.GetAsync(TEMPLATES)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    // The goldens' "yours" row is a copy, so it names what it was copied from. A template someone wrote from scratch has no such
    // name, so the check runs on the copies in "yours" (the test made one just before).
    private static JsonNode OnlyCopiesInYours(JsonNode page)
    {
        var copy = JsonNode.Parse(page.ToJsonString())!;
        copy["yours"] = new JsonArray(copy["yours"]!.AsArray().Where(r => r!["duplicatedFromName"] != null).Select(r => JsonNode.Parse(r!.ToJsonString())).ToArray());
        copy["yours"]!.AsArray().Count.ShouldBeGreaterThan(0);
        return copy;
    }

    private static async Task DuplicateAsync(HttpClient client, string serverName)
        => (await client.PostAsync($"{TEMPLATES}/{await ServerIdAsync(client, serverName)}/duplicate", null)).StatusCode.ShouldBe(HttpStatusCode.Created);

    private async Task ShouldRefuseAsync(object body, string field)
    {
        var response = await Client.PostAsJsonAsync(TEMPLATES, body);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest, field);
        (await BodyOf(response))["field"]!.GetValue<string>().ShouldBe(field);
    }
}
