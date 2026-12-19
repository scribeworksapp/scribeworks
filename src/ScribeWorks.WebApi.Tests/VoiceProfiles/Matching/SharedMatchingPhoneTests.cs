using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Kit;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// Colleagues named on a phone's recording once its audio is on the server (C5, D34). The create golden has speakers 1 and 3 named
// by the phone and 2 and 4 unnamed; the replace golden has 1 and 2 named and 3 unnamed.
[TestFixture]
public class SharedMatchingPhoneTests : VoicePhoneSpeakersFixture
{
    private const int LENA = 10;
    private const int BOB = 20;
    private const int SAM = 30;

    private readonly RecordingLiveEvents _live = new();
    private readonly List<string> _signed = [];
    private GatedSpeakerVoiceReader? _gate;
    private SharedArrange? _arrange;

    private static double Strong => MatchRules.SharedMatchAt + 0.10;

    private GatedSpeakerVoiceReader Gate => _gate ??= new GatedSpeakerVoiceReader(VoiceReader);

    private SharedArrange Arrange => _arrange ??= new SharedArrange(Factory.Services);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddSingleton<ISpeakerVoiceReader>(Gate);
        services.RemoveAll<ILiveEvents>();
        services.AddSingleton<ILiveEvents>(_live);
    };

    [SetUp]
    public async Task ArrangeTheSwitchesAndTheReader()
    {
        await Voice.SetSwitchAsync(true);
        await Voice.SetSharedAsync(true);
        VoiceReader.Reset();
    }

    [TearDown]
    public async Task LeaveNobodySigned()
    {
        await Voice.SetSharedAsync(false);
        foreach (var email in _signed)
        {
            await Arrange.StopAsync(email);
        }
    }

    [Test]
    public async Task AudioArrives_WhenColleagueSignedAndNoHint_ShouldNameThemAndTellTheOwner()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam, samId) = await PersonAsync(withProfile: false);
        var id = await CreateAsync(sam, "phone-shared-no-hint", hinted: false);
        VoiceReader.Script(id.ToString("N"), Others(4, (4, Heard(Strong))));

        (await PutAudioAsync(sam, id, new byte[2048])).EnsureSuccessStatusCode();

        var named = await WaitForNameAsync(id, 4, NameOf(lena));
        named.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        (await Voice.ReadVoiceUserIdAsync(id, 4)).ShouldBe(await Voice.ReadUserIdAsync(lena));
        (await Voice.ReadSpeakerMatchesAsync(id)).Where(r => r.Number != 4 && r.Name == null).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None);
        _live.Sent.Count(s => s.UserId == samId && s.Event is RecordingChanged changed && changed.RecordingId == id).ShouldBeGreaterThanOrEqualTo(2);
    }

    [Test]
    public async Task AudioArrives_WhenColleagueSignedAndHintHeld_ShouldNameTheColleagueAndCheckTheHint()
    {
        var lena = await SignedAsync("lena", LENA);
        var (sam, client, _) = await PersonAsync(withProfile: true);
        var id = await CreateAsync(client, "phone-shared-hint", hinted: true);
        VoiceReader.Script(id.ToString("N"), (1, Quiet(101)), (2, Voice5(SharedShapes.Blend((SAM, 0.9)))), (3, Quiet(102)), (4, Heard(Strong)));

        (await PutAudioAsync(client, id, new byte[2048])).EnsureSuccessStatusCode();

        await WaitForNameAsync(id, 4, NameOf(lena));
        var owner = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        owner.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        owner.Name.ShouldBe(NameOf(sam));
    }

    [Test]
    public async Task AudioArrives_WhenSharedMatchingIsOff_ShouldReadNoAudio()
    {
        await SignedAsync("lena", LENA);
        var (_, sam, _) = await PersonAsync(withProfile: true);
        await Voice.SetSharedAsync(false);
        var id = await CreateAsync(sam, "phone-shared-off", hinted: false);
        var fence = await CreateAsync(sam, "phone-shared-off-fence", hinted: true);
        VoiceReader.Script(id.ToString("N"), Others(4, (4, Heard(Strong))));
        VoiceReader.Script(fence.ToString("N"), (2, Voice5(SharedShapes.Blend((SAM, 0.9)))));

        (await PutAudioAsync(sam, id, new byte[2048])).EnsureSuccessStatusCode();
        (await PutAudioAsync(sam, fence, new byte[2048])).EnsureSuccessStatusCode();

        await WaitForMatchAsync(fence, 2, VoiceMatch.Matched);
        VoiceReader.Asked.ShouldBe([fence.ToString("N")]);
        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None && r.Name != "lena");
    }

    [Test]
    public async Task AudioArrives_WhenColleagueKeepsOwnRecordingsOnly_ShouldNotNameThem()
    {
        var own = $"own-only-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(own);
        await Voice.SeedProfileAsync(own, SharedShapes.Print(LENA), SpeakerModels.EMBEDDING_SHA);
        var (id, fence) = await AudioWithFenceAsync("phone-shared-own-only", Heard(Strong));

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None && r.Name != NameOf(own));
        await WaitForMatchAsync(fence, 4, VoiceMatch.Matched);
    }

    [Test]
    public async Task AudioArrives_WhenColleagueDeclinedTheRecording_ShouldNotNameThem()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam, _) = await PersonAsync(withProfile: false);
        await SignedAsync("bob", BOB);
        var id = await CreateAsync(sam, "phone-shared-declined", hinted: false);
        await Voice.SeedDeclineAsync(id, lena);
        var fence = await CreateAsync(sam, "phone-shared-declined-fence", hinted: false);
        VoiceReader.Script(id.ToString("N"), Others(4, (4, Heard(Strong))));
        VoiceReader.Script(fence.ToString("N"), Others(4, (4, Voice5(SharedShapes.Blend((BOB, Strong))))));

        (await PutAudioAsync(sam, id, new byte[2048])).EnsureSuccessStatusCode();
        (await PutAudioAsync(sam, fence, new byte[2048])).EnsureSuccessStatusCode();

        await WaitForMatchAsync(fence, 4, VoiceMatch.Matched);
        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task AudioArrives_WhenMatchIsWeak_ShouldNameNobodyAndNotTellTheOwner()
    {
        await SignedAsync("lena", LENA);
        var (_, sam, samId) = await PersonAsync(withProfile: false);
        var (id, fence) = await AudioWithFenceAsync("phone-shared-weak", Heard(MatchRules.SharedMatchAt - 0.05), sam);

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None && r.VoiceScore == null);
        await WaitForMatchAsync(fence, 4, VoiceMatch.Matched);
        var told = (Guid recording) => _live.Sent.Count(s => s.UserId == samId && s.Event is RecordingChanged changed && changed.RecordingId == recording);
        told(fence).ShouldBe(told(id) + 1);
    }

    [Test]
    public async Task AudioArrives_WhenColleagueStopsWhileTheAudioIsRead_ShouldNotNameThem()
    {
        var lena = await SignedAsync("lena", LENA);
        (await LeftAloneAsync("phone-shared-stops", async _ => await Arrange.StopAsync(lena))).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task AudioArrives_WhenColleagueDeletesTheProfileWhileTheAudioIsRead_ShouldNotNameThem()
    {
        var lena = await SignedAsync("lena", LENA);
        (await LeftAloneAsync("phone-shared-deletes", async _ => (await ClientFor(lena).DeleteAsync("/api/voice-profile")).EnsureSuccessStatusCode())).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task AudioArrives_WhenColleagueIsDeclinedWhileTheAudioIsRead_ShouldNotNameThem()
    {
        var lena = await SignedAsync("lena", LENA);
        (await LeftAloneAsync("phone-shared-declines", async id => await Voice.SeedDeclineAsync(id, lena))).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task AudioArrives_WhenTheSpeakerIsRenamedWhileTheAudioIsRead_ShouldLeaveTheNewName()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam, _) = await PersonAsync(withProfile: false);
        var id = await RunWithChangeAsync(sam, "phone-shared-renamed", async () =>
        {
            var speaker = (await ReadSpeakersAsync(await LastIdAsync())).Speakers.Single(s => s.Number == 4);
            (await sam.PatchAsJsonAsync($"/api/recordings/{await LastIdAsync()}/speakers/{speaker.Id}", new { name = "Robert Lee" })).EnsureSuccessStatusCode();
        });

        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 4);
        row.Name.ShouldBe("Robert Lee");
        row.VoiceMatch.ShouldBe(VoiceMatch.None);
        (await Voice.ReadVoiceUserIdAsync(id, 4)).ShouldBeNull();
        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldNotContain(r => r.Name == NameOf(lena));
    }

    [Test]
    public async Task AudioArrives_WhenAnotherSpeakerIsMergedIntoTheOneWithTheirVoiceWhileTheAudioIsRead_ShouldLeaveItUnnamed()
    {
        await SignedAsync("lena", LENA);
        var (_, sam, _) = await PersonAsync(withProfile: false);
        var id = await RunWithChangeAsync(sam, "phone-shared-merged", async () =>
        {
            var recording = await LastIdAsync();
            var speakers = (await ReadSpeakersAsync(recording)).Speakers;
            (await sam.PostAsJsonAsync($"/api/recordings/{recording}/speakers/{speakers.Single(s => s.Number == 4).Id}/merge", new { intoSpeakerId = speakers.Single(s => s.Number == 2).Id })).EnsureSuccessStatusCode();
        }, lenaOn: 2);

        var survivor = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        survivor.VoiceMatch.ShouldBe(VoiceMatch.None);
        survivor.Name.ShouldBeNull();
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
    }

    [Test]
    public async Task AudioArrives_WhenTheSpeakerIsRemovedWhileTheAudioIsRead_ShouldNameNobody()
    {
        await SignedAsync("lena", LENA);
        var (_, sam, _) = await PersonAsync(withProfile: false);
        var id = await RunWithChangeAsync(sam, "phone-shared-removed", async () => await Arrange.RemoveSpeakerAsync(await LastIdAsync(), 4));

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None);
        (await Voice.ReadVoiceUserIdAsync(id, 4)).ShouldBeNull();
    }

    [Test]
    public async Task AudioArrives_WhenAnotherSpeakerWithTheirVoiceIsRemovedWhileTheAudioIsRead_ShouldStillNameTheLiveOne()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam, _) = await PersonAsync(withProfile: false);
        var id = await RunWithChangeAsync(sam, "phone-shared-removed-rival", async () => await Arrange.RemoveSpeakerAsync(await LastIdAsync(), 4), lenaOn: 2, alsoOn: (4, Heard(Strong - 0.02)));

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
    }

    [Test]
    public async Task AudioArrives_WhenTheSpeakersAreReplacedWhileTheAudioIsRead_ShouldLeaveTheNewOnesAlone()
    {
        await SignedAsync("lena", LENA);
        var (_, sam, _) = await PersonAsync(withProfile: false);
        var id = await RunWithChangeAsync(sam, "phone-shared-replaced", async () =>
        {
            var recording = await LastIdAsync();
            // The replaced speakers' own check, queued by the replace, can't read: what the old read did stays, so it must have done nothing.
            Gate.FailReadsOf(recording.ToString("N"));
            // The same four speakers and lines, found again with other turn times: every row stays as it was.
            var create = CreateBody("unused");
            var speakers = create["speakers"]!.DeepClone();
            speakers["owner"] = null;
            foreach (var turn in speakers["turns"]!.AsArray())
            {
                turn!["endMs"] = turn["endMs"]!.GetValue<int>() - 50;
            }

            var body = new JsonObject
            {
                ["phoneName"] = create["phoneName"]!.DeepClone(),
                ["speakers"] = speakers,
                ["segments"] = new JsonArray(create["segments"]!.AsArray().Select(x => (JsonNode?)x!["speaker"]!.GetValue<int>()).ToArray()),
            };
            (await PutPhoneSpeakersAsyncFor(sam, recording, body)).EnsureSuccessStatusCode();
        }, lenaOn: 2);

        await WaitForQueueToDrainAsync(sam);
        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task Replace_OnARecordingWithAudio_ShouldQueueTheCheckForColleagues()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam, _) = await PersonAsync(withProfile: false);
        await Voice.SetSharedAsync(false);
        var id = await CreateAsync(sam, "phone-shared-replace", hinted: false);
        (await PutAudioAsync(sam, id, new byte[2048])).EnsureSuccessStatusCode();
        await Voice.SetSharedAsync(true);
        VoiceReader.Script(id.ToString("N"), (1, Quiet(101)), (2, Quiet(102)), (3, Heard(Strong)));
        var body = PutBody();
        body["speakers"]!["owner"] = null;

        (await PutPhoneSpeakersAsyncFor(sam, id, body)).EnsureSuccessStatusCode();

        var named = await WaitForNameAsync(id, 3, NameOf(lena));
        named.VoiceMatch.ShouldBe(VoiceMatch.Matched);
    }

    [Test]
    public async Task Replace_WhenAColleagueIsCloseToTheMatchedOwner_ShouldOnlySuggestTheOwner()
    {
        await SignedAsync("lena", LENA);
        var (_, client, _) = await PersonAsync(withProfile: true);
        await Voice.SetSharedAsync(false);
        var id = await CreateAsync(client, "phone-shared-replace-close", hinted: false);
        (await PutAudioAsync(client, id, new byte[2048])).EnsureSuccessStatusCode();
        await Voice.SetSharedAsync(true);
        var body = PutBody();
        body["speakers"]!["owner"]!["modelSha"] = SpeakerModels.EMBEDDING_SHA;
        body["speakers"]!["owner"]!["number"] = 3;
        VoiceReader.Script(id.ToString("N"), (1, Quiet(101)), (2, Quiet(102)), (3, Voice5(SharedShapes.Blend((SAM, Strong), (LENA, Strong - 0.02)))));

        (await PutPhoneSpeakersAsyncFor(client, id, body)).EnsureSuccessStatusCode();

        var row = await WaitForMatchAsync(id, 3, VoiceMatch.Suggested);
        row.Name.ShouldBeNull();
    }

    [Test]
    public async Task Replace_WhenTheCheckHearsNoVoiceForTheMatchedOwner_ShouldLeaveThemMatched()
    {
        await SignedAsync("lena", LENA);
        await SignedAsync("bob", BOB);
        var (sam, client, _) = await PersonAsync(withProfile: true);
        await Voice.SetSharedAsync(false);
        var id = await CreateAsync(client, "phone-shared-replace-unheard", hinted: false);
        (await PutAudioAsync(client, id, new byte[2048])).EnsureSuccessStatusCode();
        await Voice.SetSharedAsync(true);
        var body = PutBody();
        body["speakers"]!["owner"]!["modelSha"] = SpeakerModels.EMBEDDING_SHA;
        body["speakers"]!["owner"]!["number"] = 3;
        VoiceReader.Script(id.ToString("N"), (1, Quiet(101)), (2, Quiet(102)), (3, Voice5(SharedShapes.Blend((SAM, Strong)))));
        // The replace hears the owner; the check that follows hears only the other two.
        Gate.AfterNextRead(() =>
        {
            VoiceReader.Script(id.ToString("N"), (1, Quiet(101)), (2, Quiet(102)));
            return Task.CompletedTask;
        });

        (await PutPhoneSpeakersAsyncFor(client, id, body)).EnsureSuccessStatusCode();
        await WaitForQueueToDrainAsync(client);

        VoiceReader.Asked.Count(asked => asked == id.ToString("N")).ShouldBe(2);
        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 3);
        row.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        row.Name.ShouldBe(NameOf(sam));
    }

    [Test]
    public async Task Replace_WithAHint_ShouldNeverChangeAColleaguesMatch()
    {
        var lena = await SignedAsync("lena", LENA);
        var (sam, client, _) = await PersonAsync(withProfile: true);
        await Voice.SetSharedAsync(false);
        var id = await CreateAsync(client, "phone-shared-hint-colleague", hinted: false);
        (await PutAudioAsync(client, id, new byte[2048])).EnsureSuccessStatusCode();
        await Voice.SetColleagueMatchAsync(id, 4, lena);
        var body = PutBody();
        body["speakers"]!["owner"]!["modelSha"] = SpeakerModels.EMBEDDING_SHA;
        body["speakers"]!["owner"]!["number"] = 3;
        VoiceReader.Script(id.ToString("N"), (1, Quiet(101)), (2, Quiet(102)), (3, Voice5(SharedShapes.Blend((SAM, 0.9)))));

        (await PutPhoneSpeakersAsyncFor(client, id, body)).EnsureSuccessStatusCode();

        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 3);
        row.Name.ShouldBe(NameOf(lena));
        row.Name.ShouldNotBe(NameOf(sam));
        (await Voice.ReadVoiceUserIdAsync(id, 3)).ShouldBe(await Voice.ReadUserIdAsync(lena));
    }

    // Lena's voice is on speaker 4; while the audio is read, change() happens. The rows come back once a fence recording has named
    // Bob, so the first check is over.
    private async Task<IReadOnlyList<SpeakerMatchRead>> LeftAloneAsync(string externalId, Func<Guid, Task> change)
    {
        await SignedAsync("bob", BOB);
        var (_, sam, _) = await PersonAsync(withProfile: false);
        var id = await CreateAsync(sam, externalId, hinted: false);
        var fence = await CreateAsync(sam, externalId + "-fence", hinted: false);
        VoiceReader.Script(id.ToString("N"), Others(4, (4, Heard(Strong))));
        VoiceReader.Script(fence.ToString("N"), Others(4, (4, Voice5(SharedShapes.Blend((BOB, Strong))))));
        Gate.AfterNextRead(() => change(id));

        (await PutAudioAsync(sam, id, new byte[2048])).EnsureSuccessStatusCode();
        (await PutAudioAsync(sam, fence, new byte[2048])).EnsureSuccessStatusCode();

        await WaitForMatchAsync(fence, 4, VoiceMatch.Matched);
        return await Voice.ReadSpeakerMatchesAsync(id);
    }

    private Guid _last;

    private Task<Guid> LastIdAsync() => Task.FromResult(_last);

    // A recording with Lena's voice on speaker 4 whose audio is read once; change() runs after the read, then a fence recording
    // for Bob is checked, which shows that the first check is over.
    private async Task<Guid> RunWithChangeAsync(HttpClient sam, string externalId, Func<Task> change, int lenaOn = 4, (int Speaker, ClusterVoice Voice)? alsoOn = null)
    {
        await SignedAsync("bob", BOB);
        var id = await CreateAsync(sam, externalId, hinted: false);
        var fence = await CreateAsync(sam, externalId + "-fence", hinted: false);
        _last = id;
        VoiceReader.Script(id.ToString("N"), alsoOn is { } also ? Others(4, (lenaOn, Heard(Strong)), also) : Others(4, (lenaOn, Heard(Strong))));
        VoiceReader.Script(fence.ToString("N"), Others(4, (4, Voice5(SharedShapes.Blend((BOB, Strong))))));
        Gate.AfterNextRead(change);

        (await PutAudioAsync(sam, id, new byte[2048])).EnsureSuccessStatusCode();
        (await PutAudioAsync(sam, fence, new byte[2048])).EnsureSuccessStatusCode();

        await WaitForMatchAsync(fence, 4, VoiceMatch.Matched);
        return id;
    }

    private async Task WaitForQueueToDrainAsync(HttpClient sam)
    {
        var drain = await CreateAsync(sam, $"phone-shared-drain-{Guid.NewGuid():N}", hinted: false);
        VoiceReader.Script(drain.ToString("N"), Others(4, (4, Voice5(SharedShapes.Blend((BOB, Strong))))));
        (await PutAudioAsync(sam, drain, new byte[2048])).EnsureSuccessStatusCode();
        await WaitForMatchAsync(drain, 4, VoiceMatch.Matched);
    }

    // A recording whose audio is read with this voice on speaker 4, then a fence recording for Bob, who stays signed.
    private async Task<(Guid Id, Guid Fence)> AudioWithFenceAsync(string externalId, ClusterVoice voice, HttpClient? sam = null)
    {
        sam ??= (await PersonAsync(withProfile: false)).Client;
        await SignedAsync("bob", BOB);
        var id = await CreateAsync(sam, externalId, hinted: false);
        var fence = await CreateAsync(sam, externalId + "-fence", hinted: false);
        VoiceReader.Script(id.ToString("N"), Others(4, (4, voice)));
        VoiceReader.Script(fence.ToString("N"), Others(4, (4, Voice5(SharedShapes.Blend((BOB, Strong))))));
        (await PutAudioAsync(sam, id, new byte[2048])).EnsureSuccessStatusCode();
        (await PutAudioAsync(sam, fence, new byte[2048])).EnsureSuccessStatusCode();
        await WaitForMatchAsync(fence, 4, VoiceMatch.Matched);
        return (id, fence);
    }

    private static string NameOf(string email) => email.Split('@')[0];

    private static ClusterVoice Voice5(float[] print) => new(print, 5600);

    private static ClusterVoice Heard(double score) => Voice5(SharedShapes.Blend((LENA, score)));

    private static ClusterVoice Quiet(int dimension) => Voice5(SharedShapes.Away(dimension));

    // The other speakers of the create golden, nobody's voice, with one speaker's own voice in place of its quiet one.
    private static (int Speaker, ClusterVoice Voice)[] Others(int count, params (int Speaker, ClusterVoice Voice)[] given)
        => Enumerable.Range(1, count).Select(n => given.Any(g => g.Speaker == n) ? given.Single(g => g.Speaker == n) : (n, Quiet(100 + n))).ToArray();

    private async Task<string> SignedAsync(string name, int dimension)
    {
        var email = $"{name}-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        await Voice.SeedSharedProfileAsync(email, SharedShapes.Print(dimension), SpeakerModels.EMBEDDING_SHA);
        _signed.Add(email);
        return email;
    }

    private async Task<(string Email, HttpClient Client, Guid Id)> PersonAsync(bool withProfile)
    {
        var email = $"sam-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        if (withProfile)
        {
            await Voice.SeedProfileAsync(email, SharedShapes.Print(SAM), SpeakerModels.EMBEDDING_SHA);
        }

        return (email, ClientFor(email), await Voice.ReadUserIdAsync(email));
    }

    private static async Task<Guid> CreateAsync(HttpClient client, string externalId, bool hinted)
    {
        var body = CreateBody(externalId);
        if (hinted)
        {
            body["speakers"]!["owner"]!["modelSha"] = SpeakerModels.EMBEDDING_SHA;
        }
        else
        {
            body["speakers"]!["owner"] = null;
        }

        var response = await client.PostAsJsonAsync("/api/recordings", body);
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await JsonOf(response))!["id"]!.GetValue<string>());
    }

    private static Task<HttpResponseMessage> PutPhoneSpeakersAsyncFor(HttpClient client, Guid id, JsonNode body)
        => client.PutAsJsonAsync($"/api/recordings/{id}/speakers/phone", body);

    private Task<SpeakerMatchRead> WaitForMatchAsync(Guid id, int number, VoiceMatch match) => WaitForAsync(id, number, r => r.VoiceMatch == match, $"stay {match}");

    private Task<SpeakerMatchRead> WaitForNameAsync(Guid id, int number, string name) => WaitForAsync(id, number, r => r.Name == name, $"be named {name}");

    // The one place a wait is fine: a short, bounded loop on what the database says.
    private async Task<SpeakerMatchRead> WaitForAsync(Guid id, int number, Func<SpeakerMatchRead, bool> condition, string wanted)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == number);
        try
        {
            while (!condition(row))
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
                row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == number);
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below says what the speaker stayed.
        }

        condition(row).ShouldBeTrue($"speaker {number} should {wanted} but is {row}");
        return row;
    }
}
