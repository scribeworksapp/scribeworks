using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

// Who sees which match on a recording's speakers (D9, D18), the words that go with it, and what a viewer's JSON must not hold.
[TestFixture]
public class SharedMatchViewTests : SharedSpeakersFixture
{
    private const string W9 = "Matched names come from voice profiles: yours, and those of colleagues who signed for it. Names you give by hand are never changed.";
    private const string W10C = "Matched names come from voice profiles. Names you give by hand are never changed.";
    private const string OWN = "Matched and \"Is this you?\" come from your voice profile. Names you give by hand are never changed.";

    // The page's audio and engine fields depend on the recording, so only the speakers block is held to the golden: the note word for word, and every row's fields.
    private static void AssertLikeGolden(JsonNode view, string golden)
    {
        var expected = Golden.Load(golden)["speakers"]!;
        NoteOf(view).ShouldBe(expected["matchNote"]!.GetValue<string>());
        foreach (var row in view["speakers"]!["rows"]!.AsArray())
        {
            row!.AsObject().Select(p => p.Key).ShouldBe(expected["rows"]![0]!.AsObject().Select(p => p.Key));
        }
    }

    private static string FirstWord(string name) => name.Split(' ')[0];

    [Test]
    public async Task Owner_WithOwnAndColleagueMatches_ShouldSeeBothMarksWithTipsAndActions()
    {
        var (sam, lena, id) = await SceneAsync("owner");

        var view = await ViewAsync(sam.Client, id);

        var own = RowOf(view, 1);
        Text(own, "match").ShouldBe("matched");
        Text(own, "matchTip").ShouldBe("Recognised from your voice profile");
        Text(own, "unmatch").ShouldBe("own");
        Text(own, "unmatchLabel").ShouldBe("Not me");
        var colleague = RowOf(view, 2);
        Text(colleague, "match").ShouldBe("matched");
        Text(colleague, "matchTip").ShouldBe($"Recognised from {FirstWord(lena.Name)}'s voice profile");
        Text(colleague, "unmatch").ShouldBe("them");
        Text(colleague, "unmatchLabel").ShouldBe($"Not {lena.Name}");
        NoteOf(view).ShouldBe(W9);
        AssertLikeGolden(view, "speakers/recording-page-speakers-shared-owner.json");
    }

    [Test]
    public async Task Owner_WithASuggestion_ShouldSeeItWithoutTipOrAction()
    {
        var (sam, _, id) = await SceneAsync("suggest", lenaMatched: false);
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Suggested, 0.5);

        var row = RowOf(await ViewAsync(sam.Client, id), 1);

        Text(row, "match").ShouldBe("suggested");
        Text(row, "matchTip").ShouldBeNull();
        Text(row, "unmatch").ShouldBeNull();
        Text(row, "unmatchLabel").ShouldBeNull();
    }

    [Test]
    public async Task Owner_WithAColleagueButNoOwnMatch_ShouldGetW10cWithOrWithoutASuggestion()
    {
        var (sam, _, id) = await SceneAsync("notes");

        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.None);
        NoteOf(await ViewAsync(sam.Client, id)).ShouldBe(W10C);

        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Suggested, 0.5);
        NoteOf(await ViewAsync(sam.Client, id)).ShouldBe(W10C);
    }

    [Test]
    public async Task Owner_WithOnlyOwnMatch_ShouldGetTheOwnNoteWhenSharedIsOffOrASuggestionShowsAndW10cOtherwise()
    {
        var (sam, _, id) = await SceneAsync("own-note", lenaMatched: false);
        NoteOf(await ViewAsync(sam.Client, id)).ShouldBe(W10C);

        await Voice.SetSharedAsync(on: false);
        NoteOf(await ViewAsync(sam.Client, id)).ShouldBe(OWN);

        await Voice.SetSharedAsync(on: true);
        await Voice.SetVoiceMatchAsync(id, 3, VoiceMatch.Suggested, 0.4);
        NoteOf(await ViewAsync(sam.Client, id)).ShouldBe(OWN);
    }

    [Test]
    public async Task Owner_WithNoMatch_ShouldHaveNoNoteAndNullFields()
    {
        var (sam, _, id) = await SceneAsync("none", lenaMatched: false);
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.None);

        var view = await ViewAsync(sam.Client, id);

        NoteOf(view).ShouldBeNull();
        view["speakers"]!.AsObject().ContainsKey("matchNote").ShouldBeTrue();
        foreach (var row in view["speakers"]!["rows"]!.AsArray())
        {
            row!["matchTip"].ShouldBeNull();
            row["unmatch"].ShouldBeNull();
            row["unmatchLabel"].ShouldBeNull();
        }
    }

    [Test]
    public async Task Owner_WithColleagueMatchRetainedWhileSharedIsOff_ShouldStillSeeIt()
    {
        var (sam, _, id) = await SceneAsync("retained");
        await Voice.SetSharedAsync(on: false);

        var view = await ViewAsync(sam.Client, id);

        Text(RowOf(view, 2), "match").ShouldBe("matched");
        NoteOf(view).ShouldBe(W9);
    }

    [Test]
    public async Task MatchedPerson_AsAViewer_ShouldSeeTheirOwnMarkNoteAndNotMe()
    {
        var (sam, lena, id) = await SceneAsync("named", ownerSigned: true);
        (await ShareAsync(sam.Client, id, lena.Id)).EnsureSuccessStatusCode();

        var view = await ViewAsync(lena.Client, id);

        var row = RowOf(view, 2);
        Text(row, "match").ShouldBe("matched");
        Text(row, "matchTip").ShouldBe($"Recognised from {FirstWord(lena.Name)}'s voice profile");
        Text(row, "unmatch").ShouldBe("me");
        Text(row, "unmatchLabel").ShouldBe("Not me");
        row["isYou"]!.GetValue<bool>().ShouldBeTrue();
        Text(RowOf(view, 1), "match").ShouldBe("matched");
        Text(RowOf(view, 1), "matchTip").ShouldBe($"Recognised from {FirstWord(sam.Name)}'s voice profile");
        Text(RowOf(view, 1), "unmatch").ShouldBeNull();
        NoteOf(view).ShouldBe("You're named here from your voice profile.");
        AssertLikeGolden(view, "speakers/recording-page-speakers-shared-named.json");
    }

    [Test]
    public async Task MatchedPerson_WhoHasStoppedSharing_ShouldStillSeeTheirOwnMark()
    {
        var (sam, lena, id) = await SceneAsync("stopped", lenaSigned: false);
        (await ShareAsync(sam.Client, id, lena.Id)).EnsureSuccessStatusCode();

        var view = await ViewAsync(lena.Client, id);

        Text(RowOf(view, 2), "match").ShouldBe("matched");
        Text(RowOf(view, 2), "unmatch").ShouldBe("me");
        Text(RowOf(view, 1), "match").ShouldBeNull();
        NoteOf(view).ShouldBe("You're named here from your voice profile.");
    }

    [Test]
    public async Task Viewer_ShouldSeeAMarkOnlyWhileThatPersonsSignatureStands()
    {
        var (sam, lena, id) = await SceneAsync("viewer", ownerSigned: true);
        var mara = await PersonAsync("mara-viewer@example.test");
        (await ShareAsync(sam.Client, id, mara.Id)).EnsureSuccessStatusCode();

        var view = await ViewAsync(mara.Client, id);

        foreach (var number in new[] { 1, 2 })
        {
            var row = RowOf(view, number);
            Text(row, "match").ShouldBe("matched");
            Text(row, "unmatch").ShouldBeNull();
            Text(row, "unmatchLabel").ShouldBeNull();
        }

        Text(RowOf(view, 2), "matchTip").ShouldBe($"Recognised from {FirstWord(lena.Name)}'s voice profile");
        NoteOf(view).ShouldBe("Matched names come from voice profiles.");
        AssertLikeGolden(view, "speakers/recording-page-speakers-shared-viewer.json");

        await Voice.SetSharedAsync(on: false);
        Text(RowOf(await ViewAsync(mara.Client, id), 2), "match").ShouldBe("matched");
    }

    [Test]
    public async Task Viewer_WhenThePersonNeverSigned_ShouldSeeTheNameAndNothingElse()
    {
        var (sam, lena, id) = await SceneAsync("hidden", lenaSigned: false);
        var mara = await PersonAsync("mara-hidden@example.test");
        (await ShareAsync(sam.Client, id, mara.Id)).EnsureSuccessStatusCode();

        var view = await ViewAsync(mara.Client, id);

        foreach (var number in new[] { 1, 2 })
        {
            var row = RowOf(view, number);
            foreach (var field in new[] { "match", "matchTip", "unmatch", "unmatchLabel" })
            {
                row[field].ShouldBeNull($"{field} of speaker {number}");
            }
        }

        Text(RowOf(view, 2), "name").ShouldBe(lena.Name);
        view["speakers"]!.AsObject().ContainsKey("matchNote").ShouldBeTrue();
        NoteOf(view).ShouldBeNull();
    }

    [Test]
    public async Task Viewer_ShouldNeverSeeASuggestionOrTheOwnersWords()
    {
        var (sam, _, id) = await SceneAsync("private", ownerSigned: true);
        await Voice.SetVoiceMatchAsync(id, 3, VoiceMatch.Suggested, 0.4);
        var mara = await PersonAsync("mara-private@example.test");
        (await ShareAsync(sam.Client, id, mara.Id)).EnsureSuccessStatusCode();

        var view = await ViewAsync(mara.Client, id);
        var json = view["speakers"]!.ToJsonString();

        Text(RowOf(view, 3), "match").ShouldBeNull();
        json.ShouldNotContain("suggested");
        json.ShouldNotContain("Is this you");
        json.ShouldNotContain("colleagues who signed");
        json.ShouldNotContain("Names you give by hand");
        json.ShouldNotContain("your voice profile");
    }

    [Test]
    public async Task ServerLinkViewer_ShouldSeeWhatASharedViewerSees()
    {
        var (sam, lena, id) = await SceneAsync("link", ownerSigned: true);
        (await SetLinkScopeAsync(sam.Client, id, "server")).EnsureSuccessStatusCode();
        var mara = await PersonAsync("mara-link@example.test");

        var view = await ViewAsync(mara.Client, id);

        Text(RowOf(view, 1), "match").ShouldBe("matched");
        Text(RowOf(view, 2), "match").ShouldBe("matched");
        Text(RowOf(view, 2), "unmatch").ShouldBeNull();
        NoteOf(view).ShouldBe("Matched names come from voice profiles.");
        lena.Name.ShouldNotBeNullOrEmpty();
    }

    [Test]
    public async Task ServerLinkViewer_WhenNobodySigned_ShouldSeeNoMarkAndNoNote()
    {
        var (sam, _, id) = await SceneAsync("link-none", lenaSigned: false);
        (await SetLinkScopeAsync(sam.Client, id, "server")).EnsureSuccessStatusCode();
        var mara = await PersonAsync("mara-link-none@example.test");

        var view = await ViewAsync(mara.Client, id);

        view["speakers"]!["rows"]!.AsArray().ShouldAllBe(r => r!["match"] == null);
        NoteOf(view).ShouldBeNull();
    }

    [Test]
    public async Task Viewer_ShouldStillNotBeAbleToRenameASpeaker()
    {
        var (sam, lena, id) = await SceneAsync("rename", ownerSigned: true);
        (await ShareAsync(sam.Client, id, lena.Id)).EnsureSuccessStatusCode();
        var speaker = (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == 2).Id;

        var response = await lena.Client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{speaker}", new { name = "Someone Else" });

        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.NotFound);
    }
}
