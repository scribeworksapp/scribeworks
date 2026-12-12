using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Summaries;

namespace ScribeWorks.WebApi.Tests.SummaryTemplates;

[TestFixture]
public class SummaryTryTests : TemplatesFixture
{
    private const string TRY = "/api/summary-templates/try";

    [Test]
    public async Task Try_WhenOtherPersonsRecording_Should404()
    {
        using var other = ClientFor(await TestUsers.ApprovedAsync("try-other@example.test"));
        var theirs = await CreateAsync(other, NewRequest("try-theirs"));
        var calls = Engine.Calls;

        var response = await Client.PostAsJsonAsync(TRY, new { template = SaveBody(), recordingId = theirs });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        Engine.Calls.ShouldBe(calls);
    }

    [Test]
    public async Task Try_WhenNotSetUp_Should409()
    {
        var id = await CreateAsync(Client, NewRequest("try-not-set-up"));
        using var member = ClientFor(await TestUsers.ApprovedAsync("try-member@example.test"));
        var memberRecording = await CreateAsync(member, NewRequest("try-member-not-set-up"));
        await Ai.ClearTasksAsync();
        var calls = Engine.Calls;

        var admin = await Client.PostAsJsonAsync(TRY, new { template = SaveBody(), recordingId = id });
        var other = await member.PostAsJsonAsync(TRY, new { template = SaveBody(), recordingId = memberRecording });

        admin.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var adminMessage = (await BodyOf(admin))["error"]!.GetValue<string>();
        adminMessage.ShouldStartWith("Summaries need a language model.");
        adminMessage.ShouldContain("Settings › AI");
        other.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await BodyOf(other))["error"]!.GetValue<string>().ShouldBe("Summaries aren't set up on this server. admin, your admin, can turn them on in Settings.");
        Engine.Calls.ShouldBe(calls);
    }

    [Test]
    public async Task Try_WhenOk_ShouldReturnSectionsAndNotStore()
    {
        var id = await CreateAsync(Client, NewRequest("try-ok"));
        var probe = new SummaryProbe(Factory.Services);
        var before = await probe.CountAsync();
        var templatesBefore = (await Client.GetFromJsonAsync<JsonNode>(TEMPLATES))!;

        var response = await Client.PostAsJsonAsync(TRY, new { template = SaveBody("Unsaved idea", headings: ["Overview", "Their problems"]), recordingId = id });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyOf(response);
        var sections = body["sections"]!.AsArray();
        sections.Select(s => s!["heading"]!.GetValue<string>()).ShouldBe(["Overview", "Their problems"]);
        sections[0]!["items"]![0]!["text"]!.GetValue<string>().ShouldBe("They could not get the server address.");
        sections[1]!["items"]![0]!["atLabel"]!.GetValue<string>().ShouldBe("03:41");
        sections[1]!["items"]![1]!["owner"]!.GetValue<string>().ShouldBe("Sam");
        body["partsLabel"]!.GetValue<string>().ShouldBe("2 parts");
        body["tookLabel"]!.GetValue<string>().ShouldBe("Took 0.0 s");

        Engine.Template!.Name.ShouldBe("Unsaved idea");
        Engine.Template.Sections.Select(s => s.Heading).ShouldBe(["Overview", "Their problems"]);
        Engine.Transcript!.Title.ShouldBe("Plaud · 5 Dec 07:15");
        Engine.Transcript.Segments.Count.ShouldBe(3);
        (await probe.CountAsync()).ShouldBe(before);
        (await probe.ReadAsync(id)).ShouldBeNull();
        (await Client.GetFromJsonAsync<JsonNode>(TEMPLATES))!["yours"]!.AsArray().Count.ShouldBe(templatesBefore["yours"]!.AsArray().Count);
    }

    [Test]
    public async Task Try_WhenEveryItemHasATime_ShouldMatchGolden()
    {
        var id = await CreateAsync(Client, NewRequest("try-golden"));
        Engine.Markdown = "## Their problems\n- The email went to spam. [03:41]\n## What we promised\n- **Sam:** Send the address by text. [12:30]\n";

        var body = await BodyOf(await Client.PostAsJsonAsync(TRY, new { template = SaveBody(headings: ["Their problems", "What we promised"]), recordingId = id }));

        ContractShape.AssertMatches(body, "summary-templates/try-response.json");
        body["sections"]!.AsArray().Count.ShouldBe(2);
    }

    [Test]
    public async Task Try_WhenOneSection_ShouldSayOnePart()
    {
        var id = await CreateAsync(Client, NewRequest("try-one-part"));
        Engine.Parts = 1;
        Engine.Markdown = "## Summary\nThey agreed.\n";

        var body = await BodyOf(await Client.PostAsJsonAsync(TRY, new { template = SaveBody(headings: ["Summary"]), recordingId = id }));

        body["partsLabel"]!.GetValue<string>().ShouldBe("1 part");
        body["sections"]!.AsArray().Single()!["heading"]!.GetValue<string>().ShouldBe("Summary");
    }

    [Test]
    public async Task Try_WhenModelFails_ShouldConflictWithItsMessage()
    {
        var id = await CreateAsync(Client, NewRequest("try-fails"));
        Engine.Failure = new LlmFailure(LlmFailureKind.Unreachable, "openrouter.ai didn't answer.");

        var response = await Client.PostAsJsonAsync(TRY, new { template = SaveBody(), recordingId = id });

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await BodyOf(response))["error"]!.GetValue<string>().ShouldBe("openrouter.ai didn't answer.");
    }

    [Test]
    public async Task Try_WhenTemplateInvalid_Should400WithField()
    {
        var id = await CreateAsync(Client, NewRequest("try-invalid"));

        var response = await Client.PostAsJsonAsync(TRY, new { template = SaveBody(name: ""), recordingId = id });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await BodyOf(response))["field"]!.GetValue<string>().ShouldBe("name");
    }

    [Test]
    public async Task Editor_WhenPersonHasRecordings_ShouldOfferThem()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("try-editor@example.test"));
        var id = await CreateAsync(member, NewRequest("editor-offers"));

        var blank = (await member.GetFromJsonAsync<JsonNode>($"{TEMPLATES}/new"))!;

        var recording = blank["recordings"]!.AsArray().Single()!;
        recording["id"]!.GetValue<Guid>().ShouldBe(id);
        recording["recordedLabel"]!.GetValue<string>().ShouldBe("Sat 5 Dec 07:15");
    }
}
