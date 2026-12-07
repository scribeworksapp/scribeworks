using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Summaries.Data;
using SummaryJobReason = ScribeWorks.WebApi.Features.Summaries.SummaryJobReason;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Summaries.Api;

[TestFixture]
public class SummaryActionTests : SummaryApiFixture
{
    [Test]
    public async Task Edit_ShouldAddVersionAndMarkEdited()
    {
        var id = await ReadyAsync("edit-ok");

        var response = await Client.PutAsJsonAsync(Url(id), new { markdown = "## Overview\nJoel takes the email.\n" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var card = await BodyOf(response);
        ContractShape.AssertMatches(card, "summaries/summary-card-edited.json");
        card["editedLabel"]!.GetValue<string>().ShouldBe("Edited by hand · 2 Jan 10:04");
        card["overview"]!.GetValue<string>().ShouldBe("Joel takes the email.");
        var snapshot = (await Probe.ReadAsync(id))!;
        snapshot.Versions.Count.ShouldBe(2);
        snapshot.Current!.Kind.ShouldBe(SummaryVersionKind.Edited);
        snapshot.Versions[0].Markdown.ShouldBe(MARKDOWN);
    }

    [Test]
    public async Task Edit_WhenMarkdownEmpty_Should400()
    {
        var id = await ReadyAsync("edit-empty");

        var response = await Client.PutAsJsonAsync(Url(id), new { markdown = "  " });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await Probe.ReadAsync(id))!.Versions.Count.ShouldBe(1);
    }

    [Test]
    public async Task Edit_WhenNoSummaryYet_Should409()
    {
        var id = await CreateAsync(Client, "edit-none");

        var response = await Client.PutAsJsonAsync(Url(id), new { markdown = "## Overview\nHello.\n" });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        ContractShape.AssertMatches(await BodyOf(response), "summaries/error-bad-request.json");
    }

    [Test]
    public async Task Edit_WhenOtherPersonsRecording_Should404()
    {
        var id = await ReadyAsync("edit-others");
        using var other = ClientFor(await TestUsers.ApprovedAsync("edit-other@example.test"));

        var response = await other.PutAsJsonAsync(Url(id), new { markdown = "## Overview\nMine now.\n" });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Restore_ShouldAddVersionWithOldText()
    {
        var id = await ReadyAsync("restore-ok", new SpecVersion("## Overview\nFirst.\n"), new SpecVersion("## Overview\nSecond.\n", SummaryVersionKind.Edited));

        var response = await Client.PostAsync(Url(id, "/versions/1/restore"), content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyOf(response))["overview"]!.GetValue<string>().ShouldBe("First.");
        var snapshot = (await Probe.ReadAsync(id))!;
        snapshot.Versions.Count.ShouldBe(3);
        snapshot.Current!.Markdown.ShouldBe("## Overview\nFirst.\n");
        snapshot.Versions[1].Markdown.ShouldBe("## Overview\nSecond.\n");
    }

    [Test]
    public async Task Restore_WhenUnknownVersion_Should404()
    {
        var id = await ReadyAsync("restore-unknown");

        var response = await Client.PostAsync(Url(id, "/versions/9/restore"), content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        ContractShape.AssertMatches(await BodyOf(response), "summaries/error-not-found.json");
    }

    [Test]
    public async Task Versions_ShouldListNewestFirst()
    {
        var id = await ReadyAsync(
            "versions-list",
            new SpecVersion("## Overview\nFirst.\n", Model: "llama"),
            new SpecVersion("## Overview\nSecond.\n", SummaryVersionKind.Edited, Model: null, ByUserId: null),
            new SpecVersion("## Overview\nThird.\n", Model: "llama"));

        var body = await BodyOf(await Client.GetAsync(Url(id, "/versions")));

        ContractShape.AssertMatches(body, "summaries/summary-versions.json");
        var rows = body["versions"]!.AsArray();
        rows.Select(r => r!["number"]!.GetValue<int>()).ShouldBe([3, 2, 1]);
        rows.Select(r => r!["isCurrent"]!.GetValue<bool>()).ShouldBe([true, false, false]);
        rows[0]!["label"]!.GetValue<string>().ShouldBe("Meeting · regenerated");
        rows[1]!["label"]!.GetValue<string>().ShouldBe("Edited by hand");
        rows[2]!["label"]!.GetValue<string>().ShouldBe("Meeting · after upload");
        rows[0]!["byLabel"]!.GetValue<string>().ShouldBe("llama");
    }

    [Test]
    public async Task Summarise_ShouldEnqueueRequestedJobAndReturn202()
    {
        var id = await CreateAsync(Client, "summarise-ok");
        var template = Guid.NewGuid();

        var response = await Client.PostAsJsonAsync(Url(id), new { templateId = template });

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        ContractShape.AssertMatches(await BodyOf(response), "summaries/summary-card-none.json");
        var job = Queue.Jobs.Single(j => j.RecordingId == id && j.Reason == SummaryJobReason.Requested);
        job.Reason.ShouldBe(SummaryJobReason.Requested);
        job.TemplateId.ShouldBe(template);
    }

    [Test]
    public async Task Summarise_ShouldRecordWhoAsked()
    {
        const string email = "summarise-asker@example.test";
        using var person = ClientFor(await TestUsers.ApprovedAsync(email));
        var id = await CreateAsync(person, "summarise-asker");

        (await person.PostAsync(Url(id), content: null)).StatusCode.ShouldBe(HttpStatusCode.Accepted);

        Queue.Jobs.Single(j => j.RecordingId == id && j.Reason == SummaryJobReason.Requested).RequestedByUserId.ShouldBe(await Probe.UserIdAsync(email));
    }

    [Test]
    public async Task Summarise_WhenUpload_ShouldLeaveRequesterEmpty()
    {
        var id = await CreateAsync(Client, "summarise-upload");

        Queue.Jobs.Single(j => j.RecordingId == id && j.Reason == SummaryJobReason.AfterUpload).RequestedByUserId.ShouldBeNull();
    }

    [Test]
    public async Task Versions_WhenGeneratedForAPerson_ShouldNameThem()
    {
        const string email = "versions-asker@example.test";
        using var person = ClientFor(await TestUsers.ApprovedAsync(email));
        var asker = await Probe.UserIdAsync(email);
        var id = await CreateAsync(person, "versions-asker");
        await Seed.SummaryAsync(id, new SummarySpec
        {
            TemplateId = Guid.NewGuid(),
            TemplateName = "Meeting",
            TemplateVersion = 1,
            Versions = [new SpecVersion("## Overview\nFirst.\n", Model: "llama"), new SpecVersion("## Overview\nSecond.\n", Model: "llama", ByUserId: asker)],
        });

        var body = await BodyOf(await person.GetAsync(Url(id, "/versions")));

        ContractShape.AssertMatches(body, "summaries/summary-versions.json");
        var rows = body["versions"]!.AsArray();
        rows[0]!["byLabel"]!.GetValue<string>().ShouldEndWith(" · asked by " + await NameOfAsync(person));
        rows[0]!["byLabel"]!.GetValue<string>().ShouldStartWith("llama");
        rows[1]!["byLabel"]!.GetValue<string>().ShouldBe("llama");
    }

    private static async Task<string> NameOfAsync(HttpClient client) => (await client.GetFromJsonAsync<System.Text.Json.Nodes.JsonNode>("/api/me"))!["name"]!.GetValue<string>();

    [Test]
    public async Task Summarise_WhenOtherPersonsRecording_Should404()
    {
        var id = await CreateAsync(Client, "summarise-others");
        using var other = ClientFor(await TestUsers.ApprovedAsync("summarise-other@example.test"));

        var response = await other.PostAsync(Url(id), content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        Queue.Jobs.ShouldNotContain(j => j.RecordingId == id && j.Reason == SummaryJobReason.Requested);
    }

    [Test]
    public async Task DismissTitleSuggestion_WhenOwner_Should200WithTheCard()
    {
        var id = await ReadyAsync("dismiss-ok");

        var response = await Client.PostAsync(Url(id, "/title-suggestion/dismiss"), content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await BodyOf(response), "summaries/summary-card-ready.json");
    }

    [Test]
    public async Task DismissTitleSuggestion_WhenNoSummaryYet_Should409()
    {
        var id = await CreateAsync(Client, "dismiss-none");

        var response = await Client.PostAsync(Url(id, "/title-suggestion/dismiss"), content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await BodyOf(response))["error"]!.GetValue<string>().ShouldBe("There is no summary yet.");
    }

    [Test]
    public async Task DismissTitleSuggestion_WhenSuggestionShown_ShouldHideItAndKeepItHidden()
    {
        var id = await ReadyAsync("dismiss-hides", new SpecVersion(MARKDOWN, SuggestedTitle: "Ship on Monday"));
        (await BodyOf(await Client.GetAsync(Url(id))))["suggestedTitle"]!.GetValue<string>().ShouldBe("Ship on Monday");

        var response = await Client.PostAsync(Url(id, "/title-suggestion/dismiss"), content: null);

        (await BodyOf(response))["suggestedTitle"].ShouldBeNull();
        (await BodyOf(await Client.GetAsync(Url(id))))["suggestedTitle"].ShouldBeNull();
    }

    [Test]
    public async Task Edit_WhenVersionHadASuggestion_ShouldCarryItForward()
    {
        var id = await ReadyAsync("edit-keeps-title", new SpecVersion(MARKDOWN, SuggestedTitle: "Ship on Monday"));

        var card = await BodyOf(await Client.PutAsJsonAsync(Url(id), new { markdown = "## Overview\nEdited.\n" }));

        card["suggestedTitle"]!.GetValue<string>().ShouldBe("Ship on Monday");
        (await Probe.ReadAsync(id))!.Current!.SuggestedTitle.ShouldBe("Ship on Monday");
    }

    [Test]
    public async Task Restore_WhenVersionHadASuggestion_ShouldCarryItForward()
    {
        var id = await ReadyAsync("restore-keeps-title", new SpecVersion(MARKDOWN, SuggestedTitle: "Ship on Monday"), new SpecVersion("## Overview\nSecond.\n", SummaryVersionKind.Edited));

        await Client.PostAsync(Url(id, "/versions/1/restore"), content: null);

        (await Probe.ReadAsync(id))!.Current!.SuggestedTitle.ShouldBe("Ship on Monday");
    }

    [Test]
    public async Task DismissTitleSuggestion_WhenOtherPersonsRecording_Should404()
    {
        var id = await ReadyAsync("dismiss-others");
        using var other = ClientFor(await TestUsers.ApprovedAsync("dismiss-other@example.test"));

        var response = await other.PostAsync(Url(id, "/title-suggestion/dismiss"), content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
