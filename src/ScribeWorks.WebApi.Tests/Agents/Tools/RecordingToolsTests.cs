using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Tests.Cleanup;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Tags;

namespace ScribeWorks.WebApi.Tests.Agents.Tools;

// get_recording, get_transcript and rename_recording against real data.
[TestFixture]
[CancelAfter(60000)]
public class RecordingToolsTests : ToolsFixture
{
    private static readonly DateTimeOffset At = new(2026, 12, 5, 13, 30, 0, TimeSpan.FromHours(7));

    // Five 15-minute pages: lines at 0:04, 10:00, 14:59, 15:00 and 1:02:05, and 4500 ms for the whole-second check.
    private static readonly SegmentInputs Lines = new();

    [Test]
    public async Task GetRecording_RealData_ShouldMatchGolden()
    {
        var (person, agent) = await PersonWithAgentAsync("get-golden@example.test");
        await using var _ = agent;
        var id = await UploadTranscribedAsync(person, "Weekly team sync", Lines.All, At);

        var (isError, json) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = id });

        isError.ShouldBeFalse();
        ContractShape.AssertMatches(Node(json), "mcp/get-recording.json");
        json.GetProperty("id").GetGuid().ShouldBe(id);
        json.GetProperty("title").GetString().ShouldBe("Weekly team sync");
        json.GetProperty("recordedAt").GetString().ShouldBe("2026-12-05T13:30:00+07:00");
        json.GetProperty("recordedLabel").GetString().ShouldBe("Sat 5 Dec, 13:30");
        json.GetProperty("durationMs").GetInt64().ShouldBe(3_726_000);
        json.GetProperty("durationLabel").GetString().ShouldBe("1 h 2 min");
        json.GetProperty("source").GetString().ShouldBe("file");
        json.GetProperty("sourceLabel").GetString().ShouldBe("Plaud NotePin");
        json.GetProperty("language").GetString().ShouldBe("en");
        json.GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}");
        json.GetProperty("pages").GetInt32().ShouldBe(5);
        json.GetProperty("words").GetInt32().ShouldBeGreaterThan(0);
        json.GetProperty("transcribedLabel").GetString().ShouldBe("Sat 5 Dec, 15:40");
        json.GetProperty("uploadedLabel").GetString().ShouldBe("Fri 2 Jan, 10:04", "the fixed test clock is 03:04 UTC on 2 Jan 2026, which is 10:04 at +07:00");
    }

    [Test]
    public async Task GetRecording_ShouldCarryTheTagNames()
    {
        var (person, agent) = await PersonWithAgentAsync("get-tags@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Tagged", Lines.All, At);
        var plain = await UploadAsync(person, "Plain", Lines.All, At);
        await TagKit.PutOnAsync(person, id, await TagKit.AddAsync(person, "Zed"));
        await TagKit.PutOnAsync(person, id, await TagKit.AddAsync(person, "Acme"));

        var (_, json) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = id });
        var (_, none) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = plain });

        json.GetProperty("tags").EnumerateArray().Select(t => t.GetString()).ShouldBe(["Acme", "Zed"]);
        none.GetProperty("tags").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task GetRecording_WhenTheTranscriptTimeWasNeverSent_ShouldLeaveItNull()
    {
        var (person, agent) = await PersonWithAgentAsync("get-untimed@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Untimed", Lines.All, At);

        var (_, json) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = id });

        json.GetProperty("transcribedLabel").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task GetRecording_OtherPersons_ShouldSayNoRecordingWithThatId()
    {
        var (_, agent) = await PersonWithAgentAsync("get-stranger@example.test");
        await using var _ = agent;
        var owner = ClientFor(await TestUsers.ApprovedAsync("get-owner@example.test"));
        var theirs = await UploadAsync(owner, "Theirs", Lines.All, At);

        foreach (var id in new[] { theirs.ToString(), Guid.NewGuid().ToString(), "not-a-guid" })
        {
            var (isError, message) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = id });

            isError.ShouldBeTrue();
            message.GetString().ShouldBe(NO_RECORDING);
        }
    }

    [Test]
    public async Task GetTranscript_RealData_ShouldMatchGolden()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-golden@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Weekly team sync", Lines.All, At);

        var (isError, json) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, version = "raw" });

        isError.ShouldBeFalse();
        ContractShape.AssertMatches(Node(json), "mcp/get-transcript.json");
        json.GetProperty("recording").GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}");
        json.GetProperty("version").GetString().ShouldBe("raw");
        json.GetProperty("note").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task GetTranscript_ShouldReturnFifteenMinutePagesWithCursor()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-pages@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Pages", Lines.All, At);
        var (_, recording) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = id });

        var pages = new List<JsonElement>();
        string? cursor = null;
        do
        {
            var (isError, page) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, cursor });
            isError.ShouldBeFalse();
            pages.Add(page);
            cursor = page.GetProperty("nextCursor").GetString();
        }
        while (cursor != null && pages.Count < 20);

        pages.Count.ShouldBe(recording.GetProperty("pages").GetInt32());
        pages.Select(p => p.GetProperty("from").GetString()).ShouldBe(["0:00", "15:00", "30:00", "45:00", "1:00:00"]);
        pages[0].GetProperty("to").GetString().ShouldBe("15:00");
        pages[0].GetProperty("nextCursor").GetString().ShouldBe("900000");
        pages.Select(p => p.GetProperty("lines").GetArrayLength()).ShouldBe([3, 1, 0, 0, 1]);
        pages.SelectMany(p => p.GetProperty("lines").EnumerateArray()).Select(l => l.GetProperty("at").GetString())
            .ShouldBe(["0:04", "10:00", "14:59", "15:00", "1:02:05"]);
        pages[^1].GetProperty("to").GetString().ShouldBe("1:02:06", "the last page ends where the recording does");
    }

    [Test]
    public async Task GetTranscript_ShouldHonourFromAndTo()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-range@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Range", Lines.All, At);

        var (_, clock) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, from = "9:00", to = "11:00" });
        var (_, seconds) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, from = "3600", to = "1:03:00" });
        var (_, cursor) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, from = "0:00", cursor = "900000" });

        clock.GetProperty("from").GetString().ShouldBe("9:00");
        clock.GetProperty("to").GetString().ShouldBe("11:00");
        clock.GetProperty("lines").EnumerateArray().Select(l => l.GetProperty("at").GetString()).ShouldBe(["10:00"]);
        clock.GetProperty("nextCursor").ValueKind.ShouldBe(JsonValueKind.Null, "to cut the page short, so this is the end of what was asked for");
        seconds.GetProperty("lines").EnumerateArray().Select(l => l.GetProperty("at").GetString()).ShouldBe(["1:02:05"]);
        cursor.GetProperty("from").GetString().ShouldBe("15:00", "a cursor wins over from");

        var (isError, backwards) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, from = "5:00", to = "4:00" });
        isError.ShouldBeTrue();
        backwards.GetString().ShouldBe("to must be after from.");
        (await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, from = "later" })).Json.GetString().ShouldStartWith("from must be");
    }

    [Test]
    public async Task GetTranscript_LineLinks_ShouldUseWholeSeconds()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-links@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Links", [Line(4.5, "Half past four."), Line(600.9, "Nearly ten past.")], At);

        var (_, json) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id });

        var lines = json.GetProperty("lines").EnumerateArray().ToList();
        lines[0].GetProperty("startMs").GetInt64().ShouldBe(4500);
        lines[0].GetProperty("at").GetString().ShouldBe("0:04");
        lines[0].GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}?t=4");
        lines[1].GetProperty("at").GetString().ShouldBe("10:00");
        lines[1].GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}?t=600");
    }

    private CleanupSeed CleanSeed => new(Factory.Services, Clock);

    private async Task CleanedAsync(Guid id, params (int Index, string Text, bool KeptRaw)[] rows)
    {
        await CleanSeed.TranscriptAsync(id, CleanTranscriptState.Ready);
        await CleanSeed.SegmentsAsync(id, rows.Select(r => new CleanSegment { Index = r.Index, Text = r.Text, KeptRaw = r.KeptRaw }).ToArray());
    }

    [Test]
    public async Task GetTranscript_CleanIsDefaultWhenStored()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-clean@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Clean", [Line(4, "morning everyone um let's start")], At);
        await CleanedAsync(id, (0, "Morning everyone. Let's start.", false));

        foreach (var args in new object[] { new { recording = id }, new { recording = id, version = "clean" } })
        {
            var (isError, json) = await agent.CallToolAsync(GetTranscriptTool.NAME, args);

            isError.ShouldBeFalse();
            ContractShape.AssertMatches(Node(json), "mcp/get-transcript-clean.json");
            json.GetProperty("version").GetString().ShouldBe("clean");
            json.GetProperty("note").ValueKind.ShouldBe(JsonValueKind.Null);
            var line = json.GetProperty("lines")[0];
            line.GetProperty("text").GetString().ShouldBe("Morning everyone. Let's start.");
            line.GetProperty("startMs").GetInt32().ShouldBe(4000);
            line.GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}?t=4");
        }
    }

    [Test]
    public async Task GetTranscript_RawWhenAsked()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-raw@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Raw", [Line(4, "morning everyone um let's start")], At);
        await CleanedAsync(id, (0, "Morning everyone. Let's start.", false));

        var (_, json) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, version = "RAW" });

        json.GetProperty("version").GetString().ShouldBe("raw");
        json.GetProperty("note").ValueKind.ShouldBe(JsonValueKind.Null);
        json.GetProperty("lines")[0].GetProperty("text").GetString().ShouldBe("morning everyone um let's start");
    }

    [Test]
    public async Task GetTranscript_RawWithNoteWhenNeverCleaned()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-never@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Never", [Line(4, "Morning everyone.")], At);

        foreach (var args in new object[] { new { recording = id }, new { recording = id, version = "clean" } })
        {
            var (isError, json) = await agent.CallToolAsync(GetTranscriptTool.NAME, args);

            isError.ShouldBeFalse();
            json.GetProperty("version").GetString().ShouldBe("raw");
            json.GetProperty("note").GetString().ShouldBe("There's no cleaned-up version yet, so this is the raw transcript.");
            json.GetProperty("lines")[0].GetProperty("text").GetString().ShouldBe("Morning everyone.");
            json.GetProperty("nextCursor").ValueKind.ShouldBe(JsonValueKind.Null);
        }
    }

    [Test]
    public async Task GetTranscript_FailedCleanUpServesRawWithNote()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-failed@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Failed", [Line(4, "Morning everyone.")], At);
        await CleanSeed.TranscriptAsync(id, CleanTranscriptState.Failed);

        var (_, json) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id });

        json.GetProperty("version").GetString().ShouldBe("raw");
        json.GetProperty("note").GetString().ShouldNotBeNull();
    }

    [Test]
    public async Task GetTranscript_PartialCleanFallsBackPerLine()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-partial@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Partial", [Line(4, "first one"), Line(10, "second one"), Line(20, "third one")], At);
        await CleanedAsync(id, (0, "First one.", false), (2, "Third one, as kept.", true));

        var (_, json) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id });

        json.GetProperty("version").GetString().ShouldBe("clean");
        json.GetProperty("lines").EnumerateArray().Select(l => l.GetProperty("text").GetString())
            .ShouldBe(["First one.", "second one", "Third one, as kept."]);
    }

    [Test]
    public async Task GetTranscript_CorrectedTextIsServed()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-corrected@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Corrected", [Line(4, "Okay, let's start with the roadmap.")], At);
        (await PutAudioAsync(person, id, [1, 2, 3])).EnsureSuccessStatusCode();
        (await person.PutAsJsonAsync("/api/settings/improve-transcription", new SetImproveTranscriptionRequest(true))).EnsureSuccessStatusCode();
        await CleanedAsync(id, (0, "Okay, let's start with the roadmap.", false));

        (await person.PostAsJsonAsync($"/api/recordings/{id}/segments/0/correction", new CorrectLineRequest("raw", "Okay, let us start with the roadmap.", "Okay, let's start with the roadmap."))).EnsureSuccessStatusCode();

        var (_, clean) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id });
        var (_, raw) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, version = "raw" });
        clean.GetProperty("lines")[0].GetProperty("text").GetString().ShouldBe("Okay, let us start with the roadmap.");
        raw.GetProperty("lines")[0].GetProperty("text").GetString().ShouldBe("Okay, let us start with the roadmap.");
    }

    [Test]
    public async Task GetTranscript_UnknownVersionIsBadRequest()
    {
        var (person, agent) = await PersonWithAgentAsync("transcript-version@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Version", [Line(4, "Morning everyone.")], At);

        (await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id, version = "pretty" })).Json.GetString().ShouldStartWith("version must be");
    }

    [Test]
    public async Task GetTranscript_OtherPersons_ShouldSayNoRecordingWithThatId()
    {
        var (_, agent) = await PersonWithAgentAsync("transcript-stranger@example.test");
        await using var _ = agent;
        var owner = ClientFor(await TestUsers.ApprovedAsync("transcript-owner@example.test"));
        var theirs = await UploadAsync(owner, "Theirs", Lines.All, At);

        var (isError, message) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = theirs });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe(NO_RECORDING);
    }

    [Test]
    public async Task RenameRecording_ShouldRenameAndShowOnTheWeb()
    {
        var (person, agent) = await PersonWithAgentAsync("rename-ok@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Old title", Lines.All, At);

        var (isError, json) = await agent.CallToolAsync(RenameRecordingTool.NAME, new { recording = id, title = "  New title  " });

        isError.ShouldBeFalse();
        ContractShape.AssertMatches(Node(json), "mcp/rename-recording.json");
        json.GetProperty("recording").GetProperty("title").GetString().ShouldBe("New title");
        json.GetProperty("recording").GetProperty("url").GetString().ShouldBe($"{PUBLIC}/recordings/{id}");
        var page = await person.GetFromJsonAsync<JsonElement>($"/api/recordings/{id}");
        page.GetProperty("title").GetString().ShouldBe("New title");
    }

    [Test]
    public async Task RenameRecording_ShouldMarkTheTitleAsChanged()
    {
        var (person, agent) = await PersonWithAgentAsync("rename-changed-at@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Old title", Lines.All, At);
        (await ChangedAtAsync(id)).ShouldBeNull();

        (await agent.CallToolAsync(RenameRecordingTool.NAME, new { recording = id, title = "New title" })).IsError.ShouldBeFalse();

        (await ChangedAtAsync(id)).ShouldNotBeNull();
    }

    private async Task<DateTimeOffset?> ChangedAtAsync(Guid id)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return (await db.Recordings.AsNoTracking().SingleAsync(r => r.Id == id)).TitleChangedAt;
    }

    [Test]
    public async Task RenameRecording_WithBadTitle_ShouldNameTheArgument()
    {
        var (person, agent) = await PersonWithAgentAsync("rename-bad@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Keep me", Lines.All, At);

        foreach (var title in new[] { "   ", new string('x', 201) })
        {
            var (isError, message) = await agent.CallToolAsync(RenameRecordingTool.NAME, new { recording = id, title });

            isError.ShouldBeTrue();
            message.GetString()!.ShouldContain("title", Case.Insensitive);
        }

        (await person.GetFromJsonAsync<JsonElement>($"/api/recordings/{id}")).GetProperty("title").GetString().ShouldBe("Keep me");
    }

    [Test]
    public async Task RenameRecording_Deleted_ShouldSayNoRecordingWithThatId()
    {
        var (person, agent) = await PersonWithAgentAsync("rename-deleted@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Doomed", Lines.All, At);
        (await person.DeleteAsync($"/api/recordings/{id}")).EnsureSuccessStatusCode();

        var (isError, message) = await agent.CallToolAsync(RenameRecordingTool.NAME, new { recording = id, title = "Revived" });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe(NO_RECORDING);
        (await person.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task RenameRecording_OtherPersons_ShouldSayNoRecordingWithThatId()
    {
        var (_, agent) = await PersonWithAgentAsync("rename-stranger@example.test");
        await using var _ = agent;
        var owner = ClientFor(await TestUsers.ApprovedAsync("rename-owner@example.test"));
        var theirs = await UploadAsync(owner, "Theirs", Lines.All, At);

        var (isError, message) = await agent.CallToolAsync(RenameRecordingTool.NAME, new { recording = theirs, title = "Mine now" });

        isError.ShouldBeTrue();
        message.GetString().ShouldBe(NO_RECORDING);
        (await owner.GetFromJsonAsync<JsonElement>($"/api/recordings/{theirs}")).GetProperty("title").GetString().ShouldBe("Theirs");
    }

    private sealed class SegmentInputs
    {
        public IReadOnlyList<Features.Recordings.Contracts.SegmentInput> All { get; } =
        [
            Line(4, "Morning everyone, let's start with the beta."),
            Line(600, "Second point."),
            Line(899, "Last of the first page."),
            Line(900, "First of the second page."),
            Line(3725, "Any blockers before we close?"),
        ];
    }
}
