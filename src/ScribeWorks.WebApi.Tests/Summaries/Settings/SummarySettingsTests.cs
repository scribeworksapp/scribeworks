using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Tags;

namespace ScribeWorks.WebApi.Tests.Summaries.Settings;

[TestFixture]
public class SummarySettingsTests : SummarySettingsFixture
{
    // Ends in letters no GUID holds: a random template id once contained "3f9a".
    private const string SECRET = "sk-or-v1-supersecret-zq9w";

    [Test]
    public async Task Get_ShouldNotExposeTheEndpoint()
    {
        // Was GetSettings_WhenAdmin_ShouldShowEndpointWithoutKey: the endpoint form moved to Settings › AI, so the admin part has no endpoint at all.
        var provider = await Ai.ProviderAsync(p => p.Kind = ProviderKind.Custom, SECRET);
        await Ai.ModelAsync(provider.Id);
        await Ai.TaskAsync(LlmTask.Default, new ModelRef(provider.Id, AiKit.DEFAULT_MODEL_ID));

        var text = await (await Client.GetAsync(SETTINGS)).Content.ReadAsStringAsync();
        var body = JsonNode.Parse(text)!;

        body["isAdmin"]!.GetValue<bool>().ShouldBeTrue();
        body["admin"]!.AsObject().Select(p => p.Key).ShouldBe(["defaults"]);
        body["privacy"]!.AsObject().Select(p => p.Key).ShouldBe(["isSetUp", "note", "adminName"]);
        text.ShouldNotContain("supersecret");
        text.ShouldNotContain("zq9w");
        text.ShouldNotContain("localhost:11434");
    }

    [Test]
    public async Task Privacy_ShouldComeFromTheAiSettings()
    {
        // Was GetSettings_WhenMember_ShouldShowHostModelAndAdminOnly: the member's note is now the sentence Settings › AI shows.
        await Ai.SetUpDefaultAsync();
        using var member = ClientFor(await TestUsers.ApprovedAsync("settings-member@example.test"));

        var body = (await member.GetFromJsonAsync<JsonNode>(SETTINGS))!;
        var ai = (await member.GetFromJsonAsync<JsonNode>("/api/settings/ai"))!;

        body["isAdmin"]!.GetValue<bool>().ShouldBeFalse();
        body["admin"].ShouldBeNull();
        body["privacy"]!["isSetUp"]!.GetValue<bool>().ShouldBeTrue();
        body["privacy"]!["note"]!.GetValue<string>().ShouldBe(ai["privacyNote"]!.GetValue<string>());
        body["privacy"]!["adminName"]!.GetValue<string>().ShouldBe("admin");
    }

    [Test]
    public async Task Privacy_WhenNoTaskHasAModel_ShouldSaySummariesAreNotSetUp()
    {
        await Ai.ClearTasksAsync();

        var body = (await Client.GetFromJsonAsync<JsonNode>(SETTINGS))!;

        body["privacy"]!["isSetUp"]!.GetValue<bool>().ShouldBeFalse();
    }

    private const string TAGS_SENT = "The summary model also gets the names and descriptions of your tags, except tags with no description.";

    [Test]
    public async Task Get_WhenIHaveATagWithADescription_ShouldSayTagsAreSent()
    {
        await Ai.SetUpDefaultAsync();
        using var member = ClientFor(await TestUsers.ApprovedAsync("tags-sent@example.test"));
        await TagKit.AddAsync(member, "Hiring", "Interviews and candidates.");
        var ai = (await member.GetFromJsonAsync<JsonNode>("/api/settings/ai"))!;

        var body = (await member.GetFromJsonAsync<JsonNode>(SETTINGS))!;

        body["privacy"]!["note"]!.GetValue<string>().ShouldBe($"{ai["privacyNote"]!.GetValue<string>()} {TAGS_SENT}");
    }

    [Test]
    public async Task Get_WhenIHaveNoTagsOrOnlyTagsWithNoDescription_ShouldNotMentionTags()
    {
        await Ai.SetUpDefaultAsync();
        using var none = ClientFor(await TestUsers.ApprovedAsync("tags-none@example.test"));
        using var bare = ClientFor(await TestUsers.ApprovedAsync("tags-bare@example.test"));
        await TagKit.AddAsync(bare, "Hiring");

        var noneNote = (await none.GetFromJsonAsync<JsonNode>(SETTINGS))!["privacy"]!["note"]!.GetValue<string>();
        var bareNote = (await bare.GetFromJsonAsync<JsonNode>(SETTINGS))!["privacy"]!["note"]!.GetValue<string>();

        noneNote.ShouldNotContain("your tags");
        bareNote.ShouldNotContain("your tags");
    }

    [Test]
    public async Task Get_WhenSomeoneElseHasTags_ShouldNotMentionTags()
    {
        await Ai.SetUpDefaultAsync();
        using var owner = ClientFor(await TestUsers.ApprovedAsync("tags-owner@example.test"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("tags-other@example.test"));
        await TagKit.AddAsync(owner, "Hiring", "Interviews and candidates.");

        var note = (await other.GetFromJsonAsync<JsonNode>(SETTINGS))!["privacy"]!["note"]!.GetValue<string>();

        note.ShouldNotContain("your tags");
    }

    [Test]
    public async Task PutSettings_WhenMember_Should403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("put-member@example.test"));

        var response = await member.PutAsJsonAsync(SETTINGS, AdminRequest());

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task PutSettings_WhenNewPeopleFixed_ShouldShowItToAdmin()
    {
        var request = new
        {
            autoSummarise = false,
            newPeopleMode = "fixed",
            newPeopleTemplateId = MeetingId,
        };

        var response = await Client.PutAsJsonAsync(SETTINGS, request);
        var defaults = (await response.Content.ReadFromJsonAsync<JsonNode>())!["admin"]!["defaults"]!;

        defaults["autoSummarise"]!.GetValue<bool>().ShouldBeFalse();
        defaults["newPeopleMode"]!.GetValue<string>().ShouldBe("fixed");
        defaults["newPeopleTemplateName"]!.GetValue<string>().ShouldBe("Meeting");
        await Client.PutAsJsonAsync(SETTINGS, AdminRequest());
    }

    [Test]
    public async Task PutMine_WhenTemplateNotUsable_Should400()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("mine-bad@example.test"));

        var response = await member.PutAsJsonAsync($"{SETTINGS}/mine", new { mode = "fixed", templateId = Guid.NewGuid() });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["field"]!.GetValue<string>().ShouldBe("templateId");
    }

    [Test]
    public async Task PutMine_WhenFixedTemplateUsable_ShouldShowItAsTheDefault()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("mine-ok@example.test"));

        var response = await member.PutAsJsonAsync($"{SETTINGS}/mine", new { mode = "fixed", templateId = MeetingId });
        var mine = (await response.Content.ReadFromJsonAsync<JsonNode>())!["yourDefault"]!;

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        mine["mode"]!.GetValue<string>().ShouldBe("fixed");
        mine["templateName"]!.GetValue<string>().ShouldBe("Meeting");
        mine["templates"]!.AsArray().Count.ShouldBe(6);
        mine["templates"]![0]!["kind"]!.GetValue<string>().ShouldBe("builtIn");
    }

    [Test]
    public async Task PutMine_WhenBackToDetect_ShouldClearTheTemplate()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("mine-detect@example.test"));
        await member.PutAsJsonAsync($"{SETTINGS}/mine", new { mode = "fixed", templateId = MeetingId });

        var response = await member.PutAsJsonAsync($"{SETTINGS}/mine", new { mode = "detect", templateId = MeetingId });
        var mine = (await response.Content.ReadFromJsonAsync<JsonNode>())!["yourDefault"]!;

        mine["mode"]!.GetValue<string>().ShouldBe("detect");
        mine["templateId"].ShouldBeNull();
    }
}
