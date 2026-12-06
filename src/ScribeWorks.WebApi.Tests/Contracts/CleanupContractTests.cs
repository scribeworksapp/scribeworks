using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Tests.Cleanup;

namespace ScribeWorks.WebApi.Tests.Contracts;

// C-CL1 to C-CL5 over the real views: each state is arranged with the rows the runner or the vocabulary writer would leave. One host serves every test; each test makes its own person and recording.
[TestFixture]
public class CleanupContractTests : CleanupFixture
{
    private static readonly string[] States =
        ["none", "off", "not-set-up", "queued", "running", "ready", "partial", "failed", "kept-raw", "vocabulary-changed"];

    private static readonly string[] PageGoldens =
    [
        "recordings/recording-page.json", "recordings/recording-page-viewer.json", "speakers/recording-page-failed.json",
        "speakers/recording-page-identifying.json", "speakers/recording-page-many-speakers.json", "speakers/recording-page-needs-audio.json",
        "speakers/recording-page-one-speaker.json", "speakers/recording-page-speakers.json",
    ];

    [TestCaseSource(nameof(States))]
    public async Task GetRecording_ForEachCleanupState_ShouldMatchItsGolden(string state)
    {
        var (client, id) = await ArrangeAsync(state);

        var page = await BodyOf(await client.GetAsync($"/api/recordings/{id}"));
        var cleanup = await BodyOf(await client.GetAsync($"/api/recordings/{id}/cleanup"));

        ContractShape.AssertMatches(page["cleanup"], $"cleanup/cleanup-{state}.json");
        ContractShape.AssertMatches(cleanup, $"cleanup/cleanup-{state}.json");
        page["cleanup"]!["state"]!.GetValue<string>().ShouldBe(ExpectedState(state));
        (page["cleanup"]!["segments"] is JsonArray).ShouldBe(state is "ready" or "partial" or "kept-raw" or "vocabulary-changed");
    }

    [Test]
    public async Task GetCleanup_ShouldMatchThePageCleanupGolden()
    {
        var (client, id) = await ArrangeAsync("ready");

        var cleanup = await BodyOf(await client.GetAsync($"/api/recordings/{id}/cleanup"));

        ContractShape.AssertMatches(cleanup, "cleanup/cleanup-page.json");
        foreach (var page in PageGoldens)
        {
            JsonNode.DeepEquals(Golden.Load(page)["cleanup"], Golden.Load("cleanup/cleanup-page.json")).ShouldBeTrue($"{page} carries the page cleanup golden");
        }
        foreach (var state in States)
        {
            ContractShape.AssertMatches(Golden.Load($"cleanup/cleanup-{state}.json"), "cleanup/cleanup-page.json");
        }
    }

    [Test]
    public async Task GetChanges_WhenThereIsCleanText_ShouldMatchItsGolden()
    {
        var (client, id) = await ArrangeAsync("ready");

        var response = await client.GetAsync($"/api/recordings/{id}/cleanup/changes");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyOf(response);
        ContractShape.AssertMatches(body, "cleanup/changes.json");
        body["segments"]![0]!["startMs"]!.GetValue<long>().ShouldBe(0);
    }

    [Test]
    public async Task GetChanges_WhenThereIsNoCleanText_ShouldReturn404()
    {
        var (client, id) = await ArrangeAsync("failed");

        var response = await client.GetAsync($"/api/recordings/{id}/cleanup/changes");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        ContractShape.AssertMatches(await BodyOf(response), "cleanup/error-no-clean-text.json");
    }

    [Test]
    public async Task PostCleanup_WhenNoModelIsSet_ShouldReturn409CleanupNotSetUp()
    {
        var (client, id) = await ArrangeAsync("none");
        Settings.Setup = Settings.Setup with { Endpoint = null };

        var response = await client.PostAsJsonAsync($"/api/recordings/{id}/cleanup", new CleanupRequest("light", null));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        ContractShape.AssertMatches(await BodyOf(response), "cleanup/error-not-set-up.json");
        (await Seed.ReadAsync(id)).ShouldBeNull();
    }

    [Test]
    public async Task PostCleanup_WhenModeIsUnknown_ShouldReturnAFieldError()
    {
        var (client, id) = await ArrangeAsync("none");

        var response = await client.PostAsJsonAsync($"/api/recordings/{id}/cleanup", new CleanupRequest("shouty", null));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = await BodyOf(response);
        ContractShape.AssertMatches(body, "cleanup/error-bad-request.json");
        body["field"]!.GetValue<string>().ShouldBe("mode");
    }

    [Test]
    public async Task PostCleanup_WhenThePartDidNotFail_ShouldReturnAFieldError()
    {
        var (client, id) = await ArrangeAsync("ready");

        var response = await client.PostAsJsonAsync($"/api/recordings/{id}/cleanup", new CleanupRequest(null, 7));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await BodyOf(response))["field"]!.GetValue<string>().ShouldBe("partIndex");
    }

    [Test]
    public async Task PostCleanup_WhenAskedForAMode_ShouldReturn202WithTheView()
    {
        var (client, id) = await ArrangeAsync("none");

        var response = await client.PostAsJsonAsync($"/api/recordings/{id}/cleanup", new CleanupRequest("polished", null));

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
        ContractShape.AssertMatches(await BodyOf(response), "cleanup/cleanup-queued.json");
        (await Seed.ReadAsync(id))!.RequestedMode.ShouldBe(Features.Cleanup.Engine.CleanupMode.Polished);
    }

    [Test]
    public async Task PostCleanup_WhenThePartFailed_ShouldReturn202()
    {
        var (client, id) = await ArrangeAsync("partial");

        var response = await client.PostAsJsonAsync($"/api/recordings/{id}/cleanup", new CleanupRequest(null, 2));

        response.StatusCode.ShouldBe(HttpStatusCode.Accepted);
    }

    [Test]
    public async Task GetCleanup_WhenRecordingIsSomeoneElses_ShouldReturn404()
    {
        var (_, id) = await ArrangeAsync("ready");
        using var other = ClientFor(await TestUsers.ApprovedAsync("cleanup-stranger@example.test"));

        foreach (var response in new[]
        {
            await other.GetAsync($"/api/recordings/{id}/cleanup"),
            await other.GetAsync($"/api/recordings/{id}/cleanup/changes"),
            await other.PostAsJsonAsync($"/api/recordings/{id}/cleanup", new CleanupRequest(null, null)),
        })
        {
            response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
            ContractShape.AssertMatches(await BodyOf(response), "cleanup/error-not-found.json");
        }
    }

    [Test]
    public async Task GetTranscript_WhenVersionIsAbsent_ShouldReturnTheSameRawTextAsBefore()
    {
        var (client, id) = await ArrangeAsync("ready");

        var absent = await client.GetAsync($"/api/recordings/{id}/transcript?format=txt");
        var raw = await client.GetAsync($"/api/recordings/{id}/transcript?format=txt&version=raw");

        (await absent.Content.ReadAsStringAsync()).ShouldBe("hello there world\n");
        (await raw.Content.ReadAsByteArrayAsync()).ShouldBe(await absent.Content.ReadAsByteArrayAsync());
        raw.Content.Headers.ContentDisposition!.FileName.ShouldBe(absent.Content.Headers.ContentDisposition!.FileName);
    }

    [Test]
    public async Task GetTranscript_WhenVersionIsCleanAndThereIsNone_ShouldReturn404()
    {
        var (client, id) = await ArrangeAsync("failed");

        var response = await client.GetAsync($"/api/recordings/{id}/transcript?format=txt&version=clean");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        ContractShape.AssertMatches(await BodyOf(response), "cleanup/error-no-clean-text.json");
    }

    [Test]
    public async Task GetTranscript_WhenVersionIsClean_ShouldServeTheCleanText()
    {
        var (client, id) = await ArrangeAsync("ready");

        var response = await client.GetAsync($"/api/recordings/{id}/transcript?format=txt&version=clean");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync()).ShouldBe("We deploy it with kubectl on the Halyard cluster.\n");
    }

    [Test]
    public async Task GetTranscript_WhenVersionIsUnknown_ShouldReturn400()
    {
        var (client, id) = await ArrangeAsync("ready");

        var response = await client.GetAsync($"/api/recordings/{id}/transcript?format=txt&version=shiny");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await BodyOf(response))["field"]!.GetValue<string>().ShouldBe("version");
    }

    [Test]
    public void Request_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<CleanupRequest>("cleanup/request.json").ShouldNotBeNull();
    }

    [Test]
    public void ChangesAndErrors_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<ChangesView>("cleanup/changes.json")!["segments"]![0]!["startMs"]!.GetValue<long>().ShouldBe(12000);
        RoundTrip<ErrorResponse>("cleanup/error-not-found.json").ShouldNotBeNull();
        RoundTrip<ErrorResponse>("cleanup/error-no-clean-text.json").ShouldNotBeNull();
        RoundTrip<ErrorResponse>("cleanup/error-bad-request.json").ShouldNotBeNull();
        RoundTrip<ErrorResponse>("cleanup/error-not-set-up.json").ShouldNotBeNull();
    }

    [TestCaseSource(nameof(States))]
    public void Golden_WhenRoundTripped_ShouldMatchItself(string state)
    {
        RoundTrip<CleanupView>($"cleanup/cleanup-{state}.json").ShouldNotBeNull();
    }

    private static string ExpectedState(string state) => state switch
    {
        "not-set-up" => "notSetUp",
        "kept-raw" or "vocabulary-changed" => "ready",
        _ => state,
    };

    // A new person with a new recording, set up so the stub's pick is the golden of the named state.
    private async Task<(HttpClient Client, Guid Id)> ArrangeAsync(string state)
    {
        var email = $"cleanup-{state}-{Guid.NewGuid():N}@example.test";
        // Only an admin gets the "Set up an AI model" button, so the not-set-up golden is arranged with one.
        var client = state == "not-set-up" ? Client : ClientFor(await TestUsers.ApprovedAsync(email));
        var hasRow = state is "queued" or "running" or "ready" or "partial" or "failed" or "kept-raw" or "vocabulary-changed";

        // An upload only gets a clean-up row when clean-up is on and a model is set; take the row away unless the state has one.
        var endpoint = Settings.Setup.Endpoint;
        Settings.Setup = Settings.Setup with { Endpoint = null };
        var id = await UploadAsync(client, state == "vocabulary-changed" ? "we use cube control and then cube control again" : "hello there world");
        Settings.Setup = Settings.Setup with { Endpoint = state == "not-set-up" ? null : endpoint };
        if (state == "off")
        {
            await Seed.SetAutoAsync(email, false);
        }
        if (hasRow)
        {
            await SeedAsync(state, id, email);
        }
        return (client, id);
    }

    private async Task SeedAsync(string state, Guid id, string email)
    {
        switch (state)
        {
            case "queued":
                await Seed.TranscriptAsync(id, CleanTranscriptState.Queued);
                break;
            case "running":
                await Seed.TranscriptAsync(id, CleanTranscriptState.Running);
                break;
            case "failed":
                await Seed.TranscriptAsync(id, CleanTranscriptState.Failed);
                break;
            case "partial":
                await Seed.TranscriptAsync(id, CleanTranscriptState.Partial, row => row.KeptRawCount = 1);
                break;
            case "kept-raw":
                await Seed.TranscriptAsync(id, CleanTranscriptState.Ready, row => row.KeptRawCount = 3);
                break;
            case "vocabulary-changed":
                await Seed.TranscriptAsync(id, CleanTranscriptState.Ready, row =>
                {
                    row.KeptRawCount = 0;
                    row.StartedAt = Clock.GetUtcNow().AddHours(-1);
                });
                await Seed.TermAsync(await Seed.UserIdAsync(email), "kubectl", ["cube control"]);
                break;
            default:
                await Seed.TranscriptAsync(id, CleanTranscriptState.Ready, row => row.KeptRawCount = 0);
                break;
        }
        if (state is "ready" or "partial" or "kept-raw" or "vocabulary-changed")
        {
            await Seed.SegmentsAsync(id, new CleanSegment
            {
                Index = 0,
                Text = "We deploy it with kubectl on the Halyard cluster.",
                ParagraphStart = true,
                KeptRaw = state == "kept-raw",
                Fixes = [new CleanSegmentFix(18, 25, Guid.NewGuid(), "cube control", "kubectl", "mine")],
            });
        }
    }

    private static async Task<JsonNode> BodyOf(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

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
