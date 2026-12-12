using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Agents.Tools;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.Recordings;

// One journey through the real server: a recording with two language spans, then the phone's new transcript replacing it.
// The page, the transcript download and MCP's recording tools all show the new lines, and the one language code the
// summary, MCP and webhooks read stays one code.
[TestFixture]
[CancelAfter(60000)]
public class LanguagesJourneyTests : ToolsFixture
{
    private const string OLD_LINE = "Old opening line from the first run.";

    private static CreateRecordingRequest CreateBody()
    {
        var node = Golden.Load("recordings/create-request-languages.json");
        node["externalId"] = "journey-languages";
        node["segments"]![1]!["text"] = OLD_LINE;
        return JsonSerializer.Deserialize<CreateRecordingRequest>(node.ToJsonString(), JsonSerializerOptions.Web)! with
        {
            CopiedAt = new DateTimeOffset(2026, 12, 5, 8, 12, 0, TimeSpan.FromHours(7)),
            TranscribedAt = new DateTimeOffset(2026, 12, 5, 8, 29, 0, TimeSpan.FromHours(7)),
        };
    }

    private static async Task<JsonNode> PageAsync(HttpClient client, Guid id) => (await JsonOf(await client.GetAsync($"/api/recordings/{id}")))!;

    private static string[] TextsOf(JsonNode page) => page["segments"]!.AsArray().Select(s => s!["text"]!.GetValue<string>()).ToArray();

    // The audio starts a speakers run, and the server answers 409 until it has ended: try again, as the phone does.
    private async Task ReplaceWhenFreeAsync(HttpClient person, Guid id, JsonNode body) =>
        await new WebhookKit(Factory.Services, Clock).EventuallyAsync(
            async () =>
            {
                using var response = await person.PutAsJsonAsync($"/api/recordings/{id}/transcript", body);
                if (response.StatusCode == HttpStatusCode.Conflict)
                {
                    return false;
                }

                response.EnsureSuccessStatusCode();
                return true;
            },
            "the server takes the new transcript");

    [Test]
    public async Task Journey_WhenTheTranscriptIsReplaced_ShouldShowTheNewLinesEverywhereAndKeepOneLanguageCode()
    {
        var (person, agent) = await PersonWithAgentAsync("journey-languages@example.test");
        await using var _ = agent;
        var id = await CreateAsync(person, CreateBody());

        await PutAudioAsync(person, id, new byte[2048]);

        var before = await PageAsync(person, id);
        ContractShape.AssertMatches(before, "recordings/recording-page-languages.json");
        TextsOf(before).ShouldContain(OLD_LINE);
        before["segments"]!.AsArray().Select(s => s!["languageTag"]?.GetValue<string>()).ShouldBe(["TH", null, null, "TH"]);

        var replace = Golden.Load("recordings/replace-transcript-request.json");
        var expected = replace["segments"]!.AsArray().Select(s => s!["text"]!.GetValue<string>()).ToArray();
        await ReplaceWhenFreeAsync(person, id, replace);

        var after = await PageAsync(person, id);
        TextsOf(after).ShouldBe(expected);
        TextsOf(after).ShouldNotContain(OLD_LINE);
        after["segments"]!.AsArray().Select(s => s!["languageTag"]?.GetValue<string>()).ShouldBe(["TH", null, null, "TH"]);
        after["languages"]!["spans"]!.AsArray().Select(s => s!["timeLabel"]!.GetValue<string>()).ShouldBe(["0:00", "12:47"]);

        var download = await (await person.GetAsync($"/api/recordings/{id}/transcript?format=txt")).Content.ReadAsStringAsync();
        download.ShouldContain(expected[1]);
        download.ShouldNotContain(OLD_LINE);

        var (recordingError, recording) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = id });
        recordingError.ShouldBeFalse();
        recording.GetProperty("language").GetString().ShouldBe("en");

        var (transcriptError, transcript) = await agent.CallToolAsync(GetTranscriptTool.NAME, new { recording = id });
        transcriptError.ShouldBeFalse();
        var lines = transcript.GetProperty("lines").EnumerateArray().Select(l => l.GetProperty("text").GetString()).ToArray();
        lines.ShouldBe(expected);

        // The webhooks' payload reads this field: still one code, not a list.
        using var scope = Factory.Services.CreateScope();
        var row = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Recordings.SingleAsync(r => r.Id == id);
        row.Language.ShouldBe("en");
    }
}
