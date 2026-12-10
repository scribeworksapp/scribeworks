using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Hooks;

// K2's match on each row: the speaker's voice match as a word, and only for the recording's owner (D27).
[TestFixture]
public class ViewMatchTests : VoiceFixture
{
    private async Task<Guid> SeededAsync(string externalId)
    {
        var id = await CreateAsync(Client, NewRequest(externalId));
        await SeedSpeakersAsync(id, (1, "Lena", [0]), (2, null, [1]));
        return id;
    }

    private static JsonNode RowOf(JsonNode view, int number)
        => view["speakers"]!["rows"]!.AsArray().Single(r => r!["number"]!.GetValue<int>() == number)!;

    private async Task<JsonNode> ViewAsOwnerAsync(Guid id) => (await JsonOf(await Client.GetAsync($"/api/recordings/{id}")))!;

    [TestCase(VoiceMatch.None, null)]
    [TestCase(VoiceMatch.Matched, "matched")]
    [TestCase(VoiceMatch.Suggested, "suggested")]
    [TestCase(VoiceMatch.Confirmed, "matched")]
    [TestCase(VoiceMatch.Declined, null)]
    public async Task Rows_ShouldMapVoiceMatch(VoiceMatch match, string? expected)
    {
        var id = await SeededAsync($"view-match-{match}");
        await Voice.SetVoiceMatchAsync(id, 1, match, 0.61);

        var view = await ViewAsOwnerAsync(id);

        RowOf(view, 1)["match"]?.GetValue<string>().ShouldBe(expected);
        RowOf(view, 2)["match"].ShouldBeNull();
    }

    [Test]
    public async Task Rows_ForASharedViewer_ShouldHaveNoMatch()
    {
        var id = await SeededAsync("view-match-shared");
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Matched, 0.7);
        await Voice.SetVoiceMatchAsync(id, 2, VoiceMatch.Suggested, 0.4);
        using var viewer = ClientFor(await TestUsers.ApprovedAsync("view-match-viewer@example.test"));
        var viewerId = await UserIdOfAsync(Client, "view-match-viewer@example.test");
        (await ShareAsync(Client, id, viewerId)).EnsureSuccessStatusCode();

        var asOwner = await ViewAsOwnerAsync(id);
        var asViewer = (await JsonOf(await OpenAsViewerAsync(viewer, id)))!;

        RowOf(asOwner, 1)["match"]!.GetValue<string>().ShouldBe("matched");
        RowOf(asOwner, 2)["match"]!.GetValue<string>().ShouldBe("suggested");
        asViewer["speakers"]!["rows"]!.AsArray().Count.ShouldBe(2);
        asViewer["speakers"]!["rows"]!.AsArray().ShouldAllBe(r => r!["match"] == null);
    }

    [Test]
    public async Task Rows_WhenNoMatch_ShouldSerialiseMatchNull()
    {
        var id = await SeededAsync("view-match-none");

        var view = await ViewAsOwnerAsync(id);

        var rows = view["speakers"]!["rows"]!.AsArray();
        rows.Count.ShouldBe(2);
        rows.ShouldAllBe(r => r!.AsObject().ContainsKey("match") && r["match"] == null);
    }
}
