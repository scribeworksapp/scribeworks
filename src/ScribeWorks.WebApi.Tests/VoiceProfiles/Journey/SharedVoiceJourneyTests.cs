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

    [Test]
    public async Task NotMe_WhenLenaPressesIt_ShouldClearHerNameAndIdentifyAgainShouldNotBringItBack()
    {
        var world = await WorldAsync("notme");
        var id = await SamUploadsAsync(world, "notme");
        (await ShareAsync(world.Sam.Client, id, world.Mara.Id, world.Lena.Id)).EnsureSuccessStatusCode();
        RowOf(await SpeakersOfAsync(world.Lena.Client, id), 2)["unmatch"]!.GetValue<string>().ShouldBe("me");
        RowOf(await SpeakersOfAsync(world.Sam.Client, id), 2)["unmatch"]!.GetValue<string>().ShouldBe("them");
        Live.Clear();

        (await UnmatchAsync(world.Stranger.Client, id, 2)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await UnmatchAsync(world.Lena.Client, id, 2)).EnsureSuccessStatusCode();

        var named = new (int, string?, string?)[] { (1, null, null), (2, null, null), (3, world.Ben.Name, "matched"), (4, null, null), (5, null, null) };
        foreach (var reader in new[] { world.Sam, world.Mara, world.Lena })
        {
            (await RowsAsync(reader.Client, id)).ShouldBe(named, $"as {reader.Name}");
        }

        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
        Live.Sent.Where(x => x.Event is Features.Live.RecordingChanged changed && changed.RecordingId == id).Select(x => x.UserId).ShouldContain(world.Sam.Id);
        (await world.Sam.Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes = true, expectedSpeakers = (int?)null })).EnsureSuccessStatusCode();
        await WaitUntilDoneAsync(world.Sam.Client, id);
        (await RowsAsync(world.Sam.Client, id)).ShouldBe(named, "after Identify again");
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
    }

    [Test]
    public async Task OwnOnly_WhenBenTicksRemoveNames_ShouldTakeHisNameOffMatchesAndKeepTheOneTypedByHand()
    {
        var world = await WorldAsync("ownonly");
        var id = await SamUploadsAsync(world, "ownonly");
        var typed = RowOf(await SpeakersOfAsync(world.Sam.Client, id), 5)["id"]!.GetValue<string>();
        (await world.Sam.Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{typed}", new { name = world.Ben.Name })).EnsureSuccessStatusCode();
        (await RowsAsync(world.Sam.Client, id)).Single(r => r.Number == 5).ShouldBe((5, world.Ben.Name, null));
        Live.Clear();

        using var response = await SharedWorld.OwnOnlyAsync(world.Ben.Client, removeNames: true);

        response.EnsureSuccessStatusCode();
        (await JsonOf(response))!["shared"]!["state"]!.GetValue<string>().ShouldBe("own");
        (await RowsAsync(world.Sam.Client, id)).ShouldBe([(1, null, null), (2, world.Lena.Name, "matched"), (3, null, null), (4, null, null), (5, world.Ben.Name, null)]);
        (await Voice.ReadVoiceUserIdAsync(id, 3)).ShouldBeNull();
        Live.Sent.Where(x => x.Event is Features.Live.RecordingChanged changed && changed.RecordingId == id).Select(x => x.UserId).ShouldContain(world.Sam.Id);
        (await Voice.ReadSharedConsentIdAsync(world.Ben.Email)).ShouldBeNull();
        (await world.Sam.Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes = true, expectedSpeakers = (int?)null })).EnsureSuccessStatusCode();
        await WaitUntilDoneAsync(world.Sam.Client, id);
        (await RowsAsync(world.Sam.Client, id)).Single(r => r.Number == 3).ShouldBe((3, null, null), "his print is no longer compared");
    }

    [Test]
    public async Task OwnOnly_WhenBenDoesNotTick_ShouldKeepHisNamesWhereTheyAre()
    {
        var world = await WorldAsync("ownkeep");
        var id = await SamUploadsAsync(world, "ownkeep");

        (await SharedWorld.OwnOnlyAsync(world.Ben.Client, removeNames: false)).EnsureSuccessStatusCode();

        (await RowsAsync(world.Sam.Client, id)).Single(r => r.Number == 3).ShouldBe((3, world.Ben.Name, "matched"));
    }

    [Test]
    public async Task SharedOffAndOn_WhenMaraTurnsItOffAndOn_ShouldNameLenaAgainWithoutSigning()
    {
        var world = await WorldAsync("offon");
        var first = await SamUploadsAsync(world, "offon-1");
        var signatures = (await Voice.ReadVoiceAsync(world.Lena.Email)).Events.Count;

        (await world.Mara.Client.PutAsJsonAsync($"{ADMIN}/shared", new { enabled = false })).EnsureSuccessStatusCode();

        (await PageAsync(world.Lena.Client))["shared"]!["state"]!.GetValue<string>().ShouldBe("paused");
        (await RowsAsync(world.Sam.Client, first)).Single(r => r.Number == 2).ShouldBe((2, world.Lena.Name, "matched"), "names already given stay");
        var second = await SamUploadsAsync(world, "offon-2");
        (await RowsAsync(world.Sam.Client, second)).ShouldAllBe(r => r.Name == null, "nobody is named while it is off");

        await SharedWorld.TurnSharedOnAsync(world.Mara);

        (await PageAsync(world.Lena.Client))["shared"]!["state"]!.GetValue<string>().ShouldBe("everyone");
        (await Voice.ReadVoiceAsync(world.Lena.Email)).Events.Count.ShouldBe(signatures, "she signed nothing new");
        (await Voice.ReadVoiceAsync(world.Lena.Email)).Events.Count(e => e.Kind is VoiceEventKind.SharedConsented or VoiceEventKind.Consented).ShouldBe(1);
        var third = await SamUploadsAsync(world, "offon-3");
        (await RowsAsync(world.Sam.Client, third)).Single(r => r.Number == 2).ShouldBe((2, world.Lena.Name, "matched"));
        (await world.Sam.Client.PostAsJsonAsync($"/api/recordings/{second}/speakers/identify", new { keepFixes = true, expectedSpeakers = (int?)null })).EnsureSuccessStatusCode();
        await WaitUntilDoneAsync(world.Sam.Client, second);
        (await RowsAsync(world.Sam.Client, second)).Single(r => r.Number == 2).ShouldBe((2, world.Lena.Name, "matched"));
    }

    [Test]
    public async Task VoiceProfilesOff_WhenMaraTurnsThemOff_ShouldDeleteEveryPrintAndSwitchSharedOff()
    {
        var world = await WorldAsync("alloff");
        var id = await SamUploadsAsync(world, "alloff");

        (await world.Mara.Client.PutAsJsonAsync(ADMIN, new { enabled = false, confirm = "DELETE" })).EnsureSuccessStatusCode();

        foreach (var person in new[] { world.Lena, world.Ben, world.Dana })
        {
            var read = await Voice.ReadVoiceAsync(person.Email);
            read.Profile.ShouldBeNull($"{person.Name}'s print");
            read.Chunks.ShouldBeEmpty();
            (await PageAsync(person.Client))["state"]!.GetValue<string>().ShouldBe("off");
        }

        (await Voice.ReadSharedConsentIdAsync(world.Lena.Email)).ShouldBeNull();
        (await Voice.ReadSwitchAsync()).Enabled.ShouldBeFalse();
        var admin = await world.Mara.Client.GetFromJsonAsync<JsonNode>(ADMIN);
        admin!["shared"].ShouldBeNull();
        using var again = await world.Mara.Client.PutAsJsonAsync($"{ADMIN}/shared", new { enabled = true, places = new[] { "Singapore" }, checklist = true });
        again.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await RowsAsync(world.Sam.Client, id)).Single(r => r.Number == 2).ShouldBe((2, world.Lena.Name, "matched"), "names already given stay (D11)");

        // Switched on again, shared is still off and nobody is named in a new recording.
        (await world.Mara.Client.PutAsJsonAsync(ADMIN, new { enabled = true, policyUrl = SharedWorld.POLICY_URL, checklist = true, unusedMonths = 12 })).EnsureSuccessStatusCode();
        (await world.Mara.Client.GetFromJsonAsync<JsonNode>(ADMIN))!["shared"]!["enabled"]!.GetValue<bool>().ShouldBeFalse();
        var next = await SamUploadsAsync(world, "alloff-2");
        (await RowsAsync(world.Sam.Client, next)).ShouldAllBe(r => r.Name == null);
        (await PageAsync(world.Lena.Client))["state"]!.GetValue<string>().ShouldBe("none");
    }

    // The speaker's id is read as Sam sees it, so a person who can't open the recording can still try.
    private async Task<HttpResponseMessage> UnmatchAsync(HttpClient person, Guid recording, int number)
    {
        var speakers = await SpeakersOfAsync(Current!.Sam.Client, recording);
        return await person.PostAsync($"/api/recordings/{recording}/speakers/{RowOf(speakers, number)["id"]!.GetValue<string>()}/unmatch", null);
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
