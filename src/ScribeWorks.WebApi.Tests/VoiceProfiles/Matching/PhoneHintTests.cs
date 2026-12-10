using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// Owner matching for a phone's hint (C5 create, C6 replace) and for audio that arrives after it (D34). The create golden hints
// speaker 2 (nobody named it), the replace golden speaker 3 (also unnamed); both name speaker 1.
[TestFixture]
public class PhoneHintTests : VoicePhoneSpeakersFixture
{
    private static readonly float[] OwnerPrint = FakeVoiceEmbedder.PrintOf(5);

    [SetUp]
    public async Task ArrangeTheSwitchAndTheReader()
    {
        await Voice.SetSwitchAsync(true);
        VoiceReader.Reset();
    }

    [Test]
    public async Task Create_WithHint_ShouldBeSuggestedWithThePhonesScore()
    {
        var (_, client) = await PersonWithProfileAsync();

        var id = await PostCreateAsync(client, HintedCreateBody("hint-create"));

        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        var hinted = rows.Single(r => r.Number == 2);
        hinted.VoiceMatch.ShouldBe(VoiceMatch.Suggested);
        hinted.VoiceScore.ShouldBe(0.72);
        hinted.VoiceModelSha.ShouldBe(SpeakerModels.EMBEDDING_SHA);
        hinted.Name.ShouldBeNull();
        rows.Where(r => r.Number != 2).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task Replace_WithHintAndAudioWhenServerAgrees_ShouldBeMatchedAndNamed()
    {
        var (email, client) = await PersonWithProfileAsync();
        var id = await CreateWithAudioAsync(client, "hint-replace-agrees");
        VoiceReader.Script(id.ToString("N"), (1, Voice5000(9)), (2, Voice5000(10)), (3, Voice5000(5)));

        (await ReplaceAsync(client, id, HintedReplaceBody())).EnsureSuccessStatusCode();

        var hinted = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 3);
        hinted.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        hinted.Name.ShouldBe(NameOf(email));
        hinted.VoiceScore.ShouldNotBeNull().ShouldBe(1.0, 1e-6);
        hinted.VoiceModelSha.ShouldBe(SpeakerModels.EMBEDDING_SHA);
    }

    [Test]
    public async Task Replace_WithHintAndAudioWhenServerDisagrees_ShouldBeSuggested()
    {
        var (_, client) = await PersonWithProfileAsync();
        var id = await CreateWithAudioAsync(client, "hint-replace-disagrees");
        // The server hears the owner in speaker 1, and only part of the owner in the hinted speaker 3.
        VoiceReader.Script(id.ToString("N"), (1, Voice5000(5)), (2, Voice5000(10)), (3, new ClusterVoice(OwnerMatcherTests.Alike(0.4), 5000)));

        (await ReplaceAsync(client, id, HintedReplaceBody())).EnsureSuccessStatusCode();

        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        var hinted = rows.Single(r => r.Number == 3);
        hinted.VoiceMatch.ShouldBe(VoiceMatch.Suggested);
        hinted.VoiceScore.ShouldNotBeNull().ShouldBe(0.4, 1e-6);
        hinted.Name.ShouldBeNull();
        rows.Where(r => r.Number != 3).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task Replace_WhenReaderFails_ShouldStaySuggested()
    {
        var (_, client) = await PersonWithProfileAsync();
        var id = await CreateWithAudioAsync(client, "hint-replace-fails");
        VoiceReader.ScriptFailure(new InvalidOperationException("the engine failed"));

        (await ReplaceAsync(client, id, HintedReplaceBody())).EnsureSuccessStatusCode();

        var hinted = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 3);
        hinted.VoiceMatch.ShouldBe(VoiceMatch.Suggested);
        hinted.VoiceScore.ShouldBe(0.72);
        VoiceReader.Asked.ShouldContain(id.ToString("N"));
    }

    [Test]
    public async Task Hint_WhenModelShaDiffers_ShouldBeIgnored()
    {
        var (_, client) = await PersonWithProfileAsync();
        var body = CreateBody("hint-other-model");

        var id = await PostCreateAsync(client, body);

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None && r.VoiceScore == null);
    }

    [Test]
    public async Task Hint_WhenSwitchOff_ShouldBeIgnored()
    {
        var (_, client) = await PersonWithProfileAsync();
        await Voice.SetSwitchAsync(false);

        var id = await PostCreateAsync(client, HintedCreateBody("hint-switch-off"));

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None && r.VoiceScore == null);
    }

    [Test]
    public async Task Replace_WithOwnerNull_ShouldClearMatchAndMatchGivenName()
    {
        var (email, client) = await PersonWithProfileAsync();
        var id = await CreateWithAudioAsync(client, "hint-owner-null");
        VoiceReader.Script(id.ToString("N"), (1, Voice5000(9)), (2, Voice5000(10)), (3, Voice5000(5)));
        (await ReplaceAsync(client, id, HintedReplaceBody())).EnsureSuccessStatusCode();
        var matched = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 3);
        matched.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        matched.Name.ShouldBe(NameOf(email));
        var again = PutBody();
        again["speakers"]!["owner"] = null;

        (await ReplaceAsync(client, id, again)).EnsureSuccessStatusCode();

        var cleared = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 3);
        cleared.VoiceMatch.ShouldBe(VoiceMatch.None);
        cleared.Name.ShouldBeNull();
        cleared.VoiceScore.ShouldBeNull();
        cleared.VoiceModelSha.ShouldBeNull();
    }

    [Test]
    public async Task Replace_ShouldKeepConfirmedAndDeclined()
    {
        var (_, client) = await PersonWithProfileAsync();
        var id = await CreateWithAudioAsync(client, "hint-keeps-fixes");
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Confirmed, 0.9);
        await Voice.SetVoiceMatchAsync(id, 2, VoiceMatch.Declined, 0.8);
        VoiceReader.Script(id.ToString("N"), (1, Voice5000(9)), (2, Voice5000(10)), (3, Voice5000(5)));

        (await ReplaceAsync(client, id, HintedReplaceBody())).EnsureSuccessStatusCode();

        // The phone's numbers can move a row, so look at the rows, not at one number. The person's two answers stand, and
        // with one confirmed nobody new is Matched.
        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        rows.ShouldContain(r => r.VoiceMatch == VoiceMatch.Confirmed && r.VoiceScore > 0.89 && r.VoiceScore < 0.91);
        rows.ShouldContain(r => r.VoiceMatch == VoiceMatch.Declined && r.VoiceScore > 0.79 && r.VoiceScore < 0.81);
        rows.ShouldNotContain(r => r.VoiceMatch == VoiceMatch.Matched);
    }

    [Test]
    public async Task AudioArrives_AfterACreateWithHintWhenServerAgrees_ShouldBeMatchedAndNamed()
    {
        var (email, client) = await PersonWithProfileAsync();
        var id = await PostCreateAsync(client, HintedCreateBody("hint-audio-after"));
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2).VoiceMatch.ShouldBe(VoiceMatch.Suggested);
        VoiceReader.Script(id.ToString("N"), (1, Voice5000(9)), (2, Voice5000(5)), (3, Voice5000(10)), (4, Voice5000(11)));

        (await PutAudioAsync(client, id, new byte[2048])).EnsureSuccessStatusCode();

        var hinted = await WaitForMatchAsync(id, 2, VoiceMatch.Matched);
        hinted.Name.ShouldBe(NameOf(email));
        hinted.VoiceScore.ShouldNotBeNull().ShouldBe(1.0, 1e-6);
    }

    [Test]
    public async Task AudioArrives_WithNoSuggestedHint_ShouldReadNoAudio()
    {
        var (_, client) = await PersonWithProfileAsync();
        var withoutHint = CreateBody("hint-audio-none");
        withoutHint["speakers"]!["owner"] = null;
        var plain = await PostCreateAsync(client, withoutHint);
        var hinted = await PostCreateAsync(client, HintedCreateBody("hint-audio-none-fence"));
        VoiceReader.Script(hinted.ToString("N"), (2, Voice5000(5)));

        (await PutAudioAsync(client, plain, new byte[2048])).EnsureSuccessStatusCode();
        (await PutAudioAsync(client, hinted, new byte[2048])).EnsureSuccessStatusCode();

        // The checks run in the order they were queued, so once the second is done, a first would have been too.
        await WaitForMatchAsync(hinted, 2, VoiceMatch.Matched);
        VoiceReader.Asked.ShouldBe([hinted.ToString("N")]);
    }

    [Test]
    public async Task AudioArrives_WhenSwitchOff_ShouldReadNoAudio()
    {
        var (_, client) = await PersonWithProfileAsync();
        var first = await PostCreateAsync(client, HintedCreateBody("hint-audio-off"));
        var fence = await PostCreateAsync(client, HintedCreateBody("hint-audio-off-fence"));
        VoiceReader.Script(fence.ToString("N"), (2, Voice5000(5)));
        await Voice.SetSwitchAsync(false);

        (await PutAudioAsync(client, first, new byte[2048])).EnsureSuccessStatusCode();
        await Voice.SetSwitchAsync(true);
        (await PutAudioAsync(client, fence, new byte[2048])).EnsureSuccessStatusCode();

        await WaitForMatchAsync(fence, 2, VoiceMatch.Matched);
        VoiceReader.Asked.ShouldBe([fence.ToString("N")]);
    }

    [Test]
    public async Task Job_WhenPrintUnreadable_ShouldMatchNothing()
    {
        var (email, client) = await PersonWithProfileAsync();
        await Voice.MakePrintUnreadableAsync(email);
        var id = await CreateWithAudioAsync(client, "hint-unreadable");
        VoiceReader.Script(id.ToString("N"), (3, Voice5000(5)));

        var created = await PostCreateAsync(client, HintedCreateBody("hint-unreadable-create"));
        (await ReplaceAsync(client, id, HintedReplaceBody())).EnsureSuccessStatusCode();

        (await Voice.ReadSpeakerMatchesAsync(created)).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None);
        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        rows.ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None && r.VoiceScore == null);
        rows.ShouldNotContain(r => r.Name == NameOf(email));
        VoiceReader.Asked.ShouldBeEmpty();
    }

    [Test]
    public async Task Replace_WithAudio_ShouldAskTheReaderForTheRecordingsBlobKey()
    {
        var (_, client) = await PersonWithProfileAsync();
        var id = await CreateWithAudioAsync(client, "hint-blob-key");

        (await ReplaceAsync(client, id, HintedReplaceBody())).EnsureSuccessStatusCode();

        VoiceReader.Asked.ShouldBe([id.ToString("N")]);
    }

    private static string NameOf(string email) => email.Split('@')[0];

    private static ClusterVoice Voice5000(int printAt) => new(FakeVoiceEmbedder.PrintOf(printAt), 5000);

    private static JsonNode HintedCreateBody(string externalId)
    {
        var body = CreateBody(externalId);
        body["speakers"]!["owner"]!["modelSha"] = SpeakerModels.EMBEDDING_SHA;
        return body;
    }

    private static JsonNode HintedReplaceBody()
    {
        var body = PutBody();
        body["speakers"]!["owner"]!["modelSha"] = SpeakerModels.EMBEDDING_SHA;
        return body;
    }

    private async Task<(string Email, HttpClient Client)> PersonWithProfileAsync()
    {
        var email = $"hint-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        await Voice.SeedProfileAsync(email, OwnerPrint, SpeakerModels.EMBEDDING_SHA);
        return (email, ClientFor(email));
    }

    private static async Task<Guid> PostCreateAsync(HttpClient client, JsonNode body)
    {
        var response = await client.PostAsJsonAsync("/api/recordings", body);
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await JsonOf(response))!["id"]!.GetValue<string>());
    }

    // A recording with no hint, so the audio's arrival checks nothing, and its audio stored.
    private static async Task<Guid> CreateWithAudioAsync(HttpClient client, string externalId)
    {
        var body = CreateBody(externalId);
        body["speakers"]!["owner"] = null;
        var id = await PostCreateAsync(client, body);
        (await PutAudioAsync(client, id, new byte[2048])).EnsureSuccessStatusCode();
        return id;
    }

    private static Task<HttpResponseMessage> ReplaceAsync(HttpClient client, Guid id, JsonNode body)
        => client.PutAsJsonAsync($"/api/recordings/{id}/speakers/phone", body);

    // The one place a wait is fine: a short, bounded loop on what the database says.
    private async Task<SpeakerMatchRead> WaitForMatchAsync(Guid id, int number, VoiceMatch match)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == number);
        try
        {
            while (row.VoiceMatch != match)
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
                row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == number);
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below says what the speaker stayed.
        }

        row.VoiceMatch.ShouldBe(match);
        return row;
    }
}
