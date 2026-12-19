using System.Net;
using Microsoft.Extensions.DependencyInjection;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Agents.Mcp;
using ScribeWorks.WebApi.Tests.Summaries;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;
using static ScribeWorks.WebApi.Tests.VoiceProfiles.Journey.JourneySteps;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// Shared voice matching from the first switch to the last, through HTTP, with the real matching, the real event bus and webhook outlet
// and the real reads. Fakes: the speaker job's voices (as in VoiceJourneyTests), the voice embedder, the enrolment audio and analyser,
// the webhook receiver's socket, the summary model, and the live hub's send (kept, not delivered).
[TestFixture]
[CancelAfter(240000)]
public class SharedVoiceJourneyTests : SharedVoiceJourneyFixture
{
    [Test]
    public async Task Setup_WhenMaraTurnsSharedOn_ShouldLetLenaBenAndDanaChooseAndSamNothing()
    {
        var world = await WorldAsync("setup");

        // Lena signed with the consent, Ben signed later on the page, Dana stayed on her own recordings.
        var lena = await PageAsync(world.Lena.Client);
        lena["state"]!.GetValue<string>().ShouldBe("ready");
        lena["shared"]!["state"]!.GetValue<string>().ShouldBe("everyone");
        (await PageAsync(world.Ben.Client))["shared"]!["state"]!.GetValue<string>().ShouldBe("everyone");
        (await PageAsync(world.Dana.Client))["shared"]!["state"]!.GetValue<string>().ShouldBe("own");
        var sam = await PageAsync(world.Sam.Client);
        sam["state"]!.GetValue<string>().ShouldBe("none");
        (await PageAsync(world.Stranger.Client))["state"]!.GetValue<string>().ShouldBe("none");

        // What each signature wrote: Lena's single consent holds both, Ben's later one is its own event, Dana has none.
        var lenaRead = await Voice.ReadVoiceAsync(world.Lena.Email);
        lenaRead.Events.Single(e => e.Kind == VoiceEventKind.Consented).SharedVersion.ShouldBe("shared-1");
        (await Voice.ReadSharedConsentIdAsync(world.Lena.Email)).ShouldNotBeNull();
        var benRead = await Voice.ReadVoiceAsync(world.Ben.Email);
        benRead.Events.ShouldContain(e => e.Kind == VoiceEventKind.SharedConsented);
        (await Voice.ReadSharedConsentIdAsync(world.Ben.Email)).ShouldNotBeNull();
        (await Voice.ReadSharedConsentIdAsync(world.Dana.Email)).ShouldBeNull();
        (await Voice.ReadSharedConsentIdAsync(world.Sam.Email)).ShouldBeNull();

        // The admin's card counts the people who signed, and nobody's name.
        var card = (await Mara.Client.GetFromJsonAsync<JsonNode>(ADMIN))!["shared"]!;
        card["enabled"]!.GetValue<bool>().ShouldBeTrue();
        card["signedCount"]!.GetValue<int>().ShouldBe(2);
        card["profileCount"]!.GetValue<int>().ShouldBe(3);
        card.ToJsonString().ShouldNotContain(world.Dana.Name);
    }

    [Test]
    public async Task Upload_WhenLenaAndBenSigned_ShouldNameThemAndNotDanaOrTheCustomer()
    {
        var world = await WorldAsync("upload");

        var id = await SamUploadsAsync(world, "upload");

        var rows = await RowsAsync(world.Sam.Client, id);
        rows.ShouldBe([(1, null, null), (2, world.Lena.Name, "matched"), (3, world.Ben.Name, "matched"), (4, null, null), (5, null, null)]);
        var stored = await Voice.ReadSpeakerMatchesAsync(id);
        stored.Single(r => r.Number == 2).VoiceMatch.ShouldBe(VoiceMatch.Matched);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(world.Lena.Id);
        (await Voice.ReadVoiceUserIdAsync(id, 3)).ShouldBe(world.Ben.Id);
        stored.Where(r => r.Number is 1 or 4 or 5).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None && r.Name == null);
    }

    [Test]
    public async Task Share_WhenSamSharesWithMaraAndLena_ShouldShowEachTheSameNamesAndLeakNothing()
    {
        var world = await WorldAsync("share");
        var logFrom = Log.All.Count;
        var hook = await SamListensAsync(world);
        var id = await SamUploadsAsync(world, "share");
        (await ShareAsync(world.Sam.Client, id, world.Mara.Id, world.Lena.Id)).EnsureSuccessStatusCode();
        var named = new (int, string?, string?)[] { (1, null, null), (2, world.Lena.Name, "matched"), (3, world.Ben.Name, "matched"), (4, null, null), (5, null, null) };

        // Everyone who can open it sees the same names and marks (D4, D9); people who can't get a 404 (D12 is a count, not a door).
        (await RowsAsync(world.Sam.Client, id)).ShouldBe(named);
        (await RowsAsync(world.Mara.Client, id)).ShouldBe(named);
        (await RowsAsync(world.Lena.Client, id)).ShouldBe(named);
        foreach (var outsider in new[] { world.Ben, world.Dana, world.Stranger })
        {
            (await outsider.Client.GetAsync($"/api/recordings/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
            (await outsider.Client.GetAsync($"/api/recordings/{id}/transcript?format=txt")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        }

        // The export of every format, for the owner and the people it is shared with.
        var exports = new List<string>();
        foreach (var reader in new[] { world.Sam, world.Mara, world.Lena })
        {
            foreach (var format in new[] { "txt", "md", "srt", "vtt" })
            {
                using var response = await reader.Client.GetAsync($"/api/recordings/{id}/transcript?format={format}");
                response.EnsureSuccessStatusCode();
                var text = await response.Content.ReadAsStringAsync();
                text.ShouldContain(world.Lena.Name, customMessage: $"{reader.Name}'s {format}");
                text.ShouldContain(world.Ben.Name, customMessage: $"{reader.Name}'s {format}");
                exports.Add(text);
            }
        }

        // The agent of the owner reads the same names over MCP; a person a recording is shared with has no tools for it (D28).
        await using var agent = await McpTestClient.ForAgentAsync(this, world.Sam.Email, "read");
        var (error, transcript) = await agent.CallToolAsync("get_transcript", new { recording = id.ToString() });
        error.ShouldBeFalse();
        var mcp = transcript.GetRawText();
        mcp.ShouldContain(world.Lena.Name);
        mcp.ShouldContain(world.Ben.Name);

        // The summary request carries the names the model is given.
        (await Sam_PicksTheMeetingTemplateAsync(world)).ShouldBeTrue();
        await Seed.SummaryAsync(id, new SummarySpec { State = Features.Summaries.Data.SummaryState.Queued });
        Llm.Setup = FakeLlmSettings.Default();
        await Ai.SetUpDefaultAsync(baseUrl: "https://example.com/v1");
        await RunSummaryAsync(id);
        var labels = Engine.LastTranscript!.Segments.Select(s => s.Speaker).ToList();
        labels.ShouldBe(["Speaker 1", world.Lena.Name, world.Ben.Name, "Speaker 4", "Speaker 5"]);

        // No speakers.named from a match, and nothing about a print, a score or a person who didn't sign anywhere.
        await Receiver.WaitForAsync(1);
        var types = SentTo(hook).Select(r => JsonNode.Parse(r.Body)!["type"]!.GetValue<string>()).ToList();
        types.ShouldContain(EventTypes.RECORDING_UPLOADED);
        types.ShouldNotContain(EventTypes.SPEAKERS_NAMED);
        var everything = Everything(logFrom, world.Dana, [.. exports, mcp, JsonSerializer.Serialize(Engine.LastTranscript)]);
        ShouldMentionNothingOf(everything, world);
        var told = Live.Sent.Where(x => x.Event is Features.Live.RecordingChanged changed && changed.RecordingId == id).Select(x => x.UserId).ToList();
        told.ShouldContain(world.Sam.Id, "Sam's open screens were told the names arrived");
        told.ShouldNotContain(world.Dana.Id);
        told.ShouldNotContain(world.Ben.Id);
        told.ShouldNotContain(world.Stranger.Id);
    }

    private async Task<bool> Sam_PicksTheMeetingTemplateAsync(World world)
    {
        using var chosen = await world.Sam.Client.PutAsJsonAsync("/api/settings/summaries/mine", new { mode = "fixed", templateId = TemplateIds[BuiltInTemplates.MEETING] });
        return chosen.IsSuccessStatusCode;
    }

    private async Task RunSummaryAsync(Guid recordingId)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ISummaryJobRunner>().RunAsync(recordingId, CancellationToken.None);
    }

    // Fails naming the line, so a leak says where it was.
    private static void ShouldMentionNothingOf(string everything, World world, params string[] also)
    {
        var forbidden = new List<string> { world.Dana.Name, world.Dana.Email, world.Dana.Id.ToString(), "score", "modelSha", Features.Speakers.Engine.SpeakerModels.EMBEDDING_SHA };
        forbidden.AddRange(new[] { World.LENA, World.BEN, World.DANA, World.CUSTOMER }.Select(voice => Convert.ToBase64String(PrintBytesOf(voice))));
        forbidden.AddRange(also);
        var lines = everything.Split('\n').Where(line => !line.Contains("Executed DbCommand", StringComparison.Ordinal) && !IsSql(line)).ToList();
        foreach (var word in forbidden)
        {
            var hit = lines.FirstOrDefault(line => line.Contains(word, StringComparison.OrdinalIgnoreCase));
            hit.ShouldBeNull($"'{word}' appeared in: {hit?[..Math.Min(hit.Length, 300)]}");
        }
    }

    private static bool IsSql(string line)
        => line.TrimStart().StartsWith("SELECT ", StringComparison.Ordinal) || line.TrimStart().StartsWith("FROM ", StringComparison.Ordinal) || line.TrimStart().StartsWith("INSERT ", StringComparison.Ordinal)
            || line.TrimStart().StartsWith("UPDATE ", StringComparison.Ordinal) || line.TrimStart().StartsWith("WHERE ", StringComparison.Ordinal) || line.TrimStart().StartsWith("LIMIT ", StringComparison.Ordinal)
            || line.TrimStart().StartsWith("VALUES ", StringComparison.Ordinal) || line.TrimStart().StartsWith("RETURNING ", StringComparison.Ordinal) || line.TrimStart().StartsWith("LEFT JOIN ", StringComparison.Ordinal);

    private static byte[] PrintBytesOf(float first)
    {
        var print = FakeVoiceEmbedder.PrintOf(first);
        var bytes = new byte[print.Length * sizeof(float)];
        Buffer.BlockCopy(print, 0, bytes, 0, bytes.Length);
        return bytes;
    }
}
