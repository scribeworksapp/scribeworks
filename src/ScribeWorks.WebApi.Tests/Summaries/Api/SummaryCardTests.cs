using System.Net;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.SummaryTemplates;

namespace ScribeWorks.WebApi.Tests.Summaries.Api;

[TestFixture]
public class SummaryCardTests : SummaryApiFixture
{
    [Test]
    public async Task GetRecordingPage_ShouldCarrySummaryCard()
    {
        var id = await ReadyAsync("card-page");

        var page = await BodyOf(await Client.GetAsync($"/api/recordings/{id}"));
        var card = await BodyOf(await Client.GetAsync(Url(id)));

        ContractShape.AssertMatches(card, "summaries/summary-card-ready.json");
        page["summary"]!["state"]!.GetValue<string>().ShouldBe("ready");
        page["summary"]!["overview"]!.GetValue<string>().ShouldBe("The team agreed to ship on Monday.");
        page["summary"]!["markdown"]!.GetValue<string>().ShouldBe(MARKDOWN);
    }

    [Test]
    public async Task Card_WhenReady_ShouldCarryLabelsSectionsAndCopyText()
    {
        var id = await ReadyAsync("card-ready");

        var card = await BodyOf(await Client.GetAsync(Url(id)));

        card["template"]!["label"]!.GetValue<string>().ShouldBe("Meeting · detected");
        card["madeLabel"]!.GetValue<string>().ShouldStartWith("Made 2 Jan ");
        card["details"]!["detected"]!.GetValue<string>().ShouldBe("Meeting · 92% sure");
        card["details"]!["sentTo"]!.GetValue<string>().ShouldBe("example.com · text only");
        card["details"]!["versions"]!.GetValue<string>().ShouldBe("1");
        var decisions = card["sections"]![0]!;
        decisions["heading"]!.GetValue<string>().ShouldBe("Decisions");
        decisions["items"]![0]!["atLabel"]!.GetValue<string>().ShouldBe("12:18");
        decisions["items"]![1]!["owner"]!.GetValue<string>().ShouldBe("Marco");
        var copy = card["copyText"]!.GetValue<string>();
        copy.ShouldStartWith("# Weekly planning\nThu 3 Dec 2026, 10:00 · 31:55 · Meeting summary\n\n## Overview\n");
        copy.ShouldContain("- **Marco:** Fix the bug. (11:20)");
        copy.ShouldContain("\nLink: http://localhost/recordings/" + id);
    }

    [Test]
    public async Task Card_WhenTemplateChangedSince_ShouldSayOlderVersion()
    {
        var builtIns = await Seed.BuiltInsAsync();
        var meeting = builtIns[BuiltInTemplates.MEETING];
        var id = await CreateAsync(Client, "card-older");
        await Seed.SummaryAsync(id, new SummarySpec
        {
            TemplateId = meeting,
            TemplateName = "Meeting",
            TemplateVersion = 1,
            Versions = [new SpecVersion(MARKDOWN, TemplateVersion: 1)],
        });
        (await BodyOf(await Client.GetAsync(Url(id))))["olderTemplateVersion"]!.GetValue<bool>().ShouldBeFalse();

        await Seed.EditBuiltInAsync(BuiltInTemplates.MEETING, t => t.Version = 2);

        (await BodyOf(await Client.GetAsync(Url(id))))["olderTemplateVersion"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Card_WhenRunning_ShouldShowPhaseKeepCurrentContentAndPoll()
    {
        var id = await CreateAsync(Client, "card-running");
        await Seed.SummaryAsync(id, new SummarySpec
        {
            State = SummaryState.Summarising,
            PartsDone = 2,
            PartsTotal = 5,
            TemplateId = Guid.NewGuid(),
            TemplateName = "Lecture",
            Detected = true,
        });

        var card = await BodyOf(await Client.GetAsync(Url(id)));

        ContractShape.AssertMatches(card, "summaries/summary-card-running.json");
        card["stateLabel"]!.GetValue<string>().ShouldBe("Summarising part 3 of 5");
        card["pollAfterMs"]!.GetValue<int>().ShouldBe(3000);
        card["partsDone"]!.GetValue<int>().ShouldBe(2);
        card["stateDetail"]!.GetValue<string>().ShouldBe("Lecture · started just now");
        card["markdown"].ShouldBeNull();
    }

    [Test]
    public async Task Card_WhenRegenerating_ShouldKeepOldTextAndSayWhatIsMade()
    {
        var interview = await Seed.TemplateAsync(new TemplateSpecRow("Interview"));
        var id = await CreateAsync(Client, "card-regen");
        await Seed.SummaryAsync(id, new SummarySpec
        {
            State = SummaryState.Queued,
            Position = 3,
            RequestedTemplateId = interview,
            TemplateId = Guid.NewGuid(),
            TemplateName = "Meeting",
            Detected = true,
            DetectConfidence = 92,
            RunnerUpTemplateName = "1:1",
            RunnerUpConfidence = 5,
            SampleFromMs = 0,
            SampleToMs = 192_000,
            Versions = [new SpecVersion(MARKDOWN)],
        });

        var card = await BodyOf(await Client.GetAsync(Url(id)));

        ContractShape.AssertMatches(card, "summaries/summary-card-regenerating.json");
        card["regenerating"]!.GetValue<string>().ShouldBe("Making a new summary with Interview. The current one stays until it's ready.");
        card["stateDetail"]!.GetValue<string>().ShouldBe("Waiting for 2 other summaries to finish.");
        card["overview"]!.GetValue<string>().ShouldBe("The team agreed to ship on Monday.");
    }

    [Test]
    public async Task Card_WhenFailed_ShouldCarryErrorAndLetAdminSetUp()
    {
        var id = await CreateAsync(Client, "card-failed");
        await Seed.SummaryAsync(id, new SummarySpec { State = SummaryState.Failed, Error = "The model's server didn't answer.", PartsDone = 2, PartsTotal = 5, TemplateId = Guid.NewGuid(), TemplateName = "Lecture" });

        var card = await BodyOf(await Client.GetAsync(Url(id)));

        ContractShape.AssertMatches(card, "summaries/summary-card-failed.json");
        card["error"]!.GetValue<string>().ShouldBe("The model's server didn't answer.");
        card["canSetUp"]!.GetValue<bool>().ShouldBeTrue();
        card["pollAfterMs"].ShouldBeNull();
    }

    [Test]
    public async Task Card_WhenNotSure_ShouldOfferBothChoices()
    {
        var meeting = Guid.NewGuid();
        var oneOnOne = Guid.NewGuid();
        var id = await CreateAsync(Client, "card-notsure");
        await Seed.SummaryAsync(id, new SummarySpec
        {
            TemplateId = Guid.NewGuid(),
            TemplateName = "General",
            NotSure = true,
            DetectConfidence = 48,
            DetectTopTemplateId = meeting,
            DetectTopTemplateName = "Meeting",
            RunnerUpTemplateId = oneOnOne,
            RunnerUpTemplateName = "1:1",
            RunnerUpConfidence = 41,
            SampleFromMs = 0,
            SampleToMs = 192_000,
            Versions = [new SpecVersion(MARKDOWN)],
        });

        var card = await BodyOf(await Client.GetAsync(Url(id)));

        ContractShape.AssertMatches(card, "summaries/summary-card-not-sure.json");
        card["template"]!["label"]!.GetValue<string>().ShouldBe("General · not sure");
        card["notSure"]!["message"]!.GetValue<string>().ShouldBe("It looked like a Meeting (48%) or a 1:1 (41%), so this summary uses General.");
        var choices = card["notSure"]!["choices"]!.AsArray();
        choices.Count.ShouldBe(2);
        choices[0]!["label"]!.GetValue<string>().ShouldBe("Use Meeting");
        choices[0]!["templateId"]!.GetValue<Guid>().ShouldBe(meeting);
        choices[1]!["label"]!.GetValue<string>().ShouldBe("Use 1:1");
        choices[1]!["templateId"]!.GetValue<Guid>().ShouldBe(oneOnOne);
        card["details"]!["runnerUp"]!.GetValue<string>().ShouldBe("1:1 · 41%");
    }

    [Test]
    public async Task Card_WhenNotSureWithoutTopChoice_ShouldOfferTheRunnerUpAlone()
    {
        var oneOnOne = Guid.NewGuid();
        var id = await CreateAsync(Client, "card-notsure-legacy");
        await Seed.SummaryAsync(id, new SummarySpec
        {
            TemplateId = Guid.NewGuid(),
            TemplateName = "General",
            NotSure = true,
            DetectConfidence = 48,
            RunnerUpTemplateId = oneOnOne,
            RunnerUpTemplateName = "1:1",
            RunnerUpConfidence = 41,
            Versions = [new SpecVersion(MARKDOWN)],
        });

        var card = await BodyOf(await Client.GetAsync(Url(id)));

        card["notSure"]!["message"]!.GetValue<string>().ShouldBe("It looked like a 1:1 (41%), so this summary uses General.");
        card["notSure"]!["choices"]!.AsArray().Count.ShouldBe(1);
    }

    [Test]
    public async Task Card_WhenNotSetUp_ShouldDifferForAdminAndMember()
    {
        await Ai.ClearTasksAsync();
        var id = await CreateAsync(Client, "card-notsetup");
        using var member = ClientFor(await TestUsers.ApprovedAsync("notsetup-member@example.test"));
        var memberRecording = await CreateAsync(member, "card-notsetup-member");

        var admin = await BodyOf(await Client.GetAsync(Url(id)));
        var other = await BodyOf(await member.GetAsync(Url(memberRecording)));

        ContractShape.AssertMatches(admin, "summaries/summary-card-not-set-up.json");
        admin["canSetUp"]!.GetValue<bool>().ShouldBeTrue();
        other["state"]!.GetValue<string>().ShouldBe("notSetUp");
        other["canSetUp"]!.GetValue<bool>().ShouldBeFalse();
        other["stateDetail"]!.GetValue<string>().ShouldContain("your admin");
    }

    [Test]
    public async Task Card_WhenTooShortOrNotSummarisedYet_ShouldSayWhich()
    {
        var shortId = await CreateAsync(Client, "card-short", words: 38);
        var plainId = await CreateAsync(Client, "card-plain");

        var tooShort = await BodyOf(await Client.GetAsync(Url(shortId)));
        var none = await BodyOf(await Client.GetAsync(Url(plainId)));

        tooShort["state"]!.GetValue<string>().ShouldBe("tooShort");
        tooShort["stateDetail"]!.GetValue<string>().ShouldBe("38 words. The transcript says it all.");
        none["state"]!.GetValue<string>().ShouldBe("none");
    }

    [Test]
    public async Task Card_WhenThaiOfRealisticLength_ShouldNotBeTooShort()
    {
        var longId = await CreateAsync(Client, "card-thai-long", ThaiSamples.VoiceNote);
        var tinyId = await CreateAsync(Client, "card-thai-tiny", ThaiSamples.Tiny);

        var thaiLong = await BodyOf(await Client.GetAsync(Url(longId)));
        var tiny = await BodyOf(await Client.GetAsync(Url(tinyId)));

        thaiLong["state"]!.GetValue<string>().ShouldBe("none");
        tiny["state"]!.GetValue<string>().ShouldBe("tooShort");
    }

    [Test]
    public async Task Card_WhenOtherPersonsRecording_Should404()
    {
        var id = await ReadyAsync("card-others");
        using var other = ClientFor(await TestUsers.ApprovedAsync("card-other@example.test"));

        var response = await other.GetAsync(Url(id));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task List_ShouldCarryOnePillPerRecording()
    {
        var has = await ReadyAsync("pill-has");
        var edited = await ReadyAsync("pill-edited", new SpecVersion(MARKDOWN), new SpecVersion("## Overview\nEdited.\n", SummaryVersionKind.Edited));
        var running = await CreateAsync(Client, "pill-running");
        await Seed.SummaryAsync(running, new SummarySpec { State = SummaryState.Summarising, PartsDone = 2, PartsTotal = 5 });
        var failed = await CreateAsync(Client, "pill-failed");
        await Seed.SummaryAsync(failed, new SummarySpec { State = SummaryState.Failed, Error = "No." });
        var none = await CreateAsync(Client, "pill-none");
        var shortOne = await CreateAsync(Client, "pill-short", words: 5);

        var list = await BodyOf(await Client.GetAsync("/api/recordings"));

        string Pill(Guid id)
        {
            var pill = list["rows"]!.AsArray().Single(r => r!["id"]!.GetValue<Guid>() == id)!["summary"]!;
            return $"{pill["kind"]}|{pill["label"]}";
        }

        Pill(has).ShouldBe("has|Meeting");
        Pill(edited).ShouldBe("has|Meeting · edited");
        Pill(running).ShouldBe("running|Part 3 of 5");
        Pill(failed).ShouldBe("failed|Failed");
        Pill(none).ShouldBe("none|None");
        Pill(shortOne).ShouldBe("none|Too short");
    }
}
