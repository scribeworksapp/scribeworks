using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Matching;
using ScribeWorks.WebApi.Tests.Identity.Proxy.SignIn;
using ScribeWorks.WebApi.Tests.Webhooks;
using Serilog;
using Serilog.Events;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// Colleagues named on a server speaker run (C5): Lena and Bob signed for shared matching, Sam owns the recording.
[TestFixture]
public class SharedMatchingJobTests : VoiceJobsFixture
{
    private const int LENA = 10;
    private const int BOB = 20;
    private const int SAM = 30;

    // Clusters 7, 3 and 5 become speakers 1, 2 and 3; the third is a second long.
    private static readonly SpeakerTurn[] ThreeVoices = [new(0, 4200, 7), new(4200, 9800, 3), new(3_722_000, 3_723_000, 5)];

    private readonly CapturingRecordingEvents _events = new();
    private readonly CapturedLogs _log = new();
    private readonly List<string> _signed = [];
    private SharedArrange? _arrange;

    private static double Strong => MatchRules.SharedMatchAt + 0.10;

    private SharedArrange Arrange => _arrange ??= new SharedArrange(Factory.Services);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddSingleton<IRecordingEvents>(_events);
        services.AddSerilog(logger => logger.MinimumLevel.Is(LogEventLevel.Debug).MinimumLevel.Override("Microsoft.EntityFrameworkCore", LogEventLevel.Warning).WriteTo.Sink(_log), preserveStaticLogger: true);
    };

    [SetUp]
    public async Task ArrangeTheSwitchesAndTheVoices()
    {
        await Voice.SetSwitchAsync(true);
        await Voice.SetSharedAsync(true);
        Diarizer.Script(ThreeVoices);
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
    public async Task Job_WhenColleagueSignedAndOwnerHasNoProfile_ShouldNameThemWithTheirAccountName()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, Away(101)));

        var id = await RunAsync(sam, "shared-job-named");

        CallsFor(id).ShouldHaveSingleItem().WantVoices.ShouldBeTrue();
        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        var named = rows.Single(r => r.Number == 2);
        named.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        named.Name.ShouldBe(NameOf(lena));
        named.VoiceScore.ShouldNotBeNull().ShouldBe(Strong, 1e-5);
        named.VoiceModelSha.ShouldBe(SpeakerModels.EMBEDDING_SHA);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(await Voice.ReadUserIdAsync(lena));
        rows.Where(r => r.Number != 2).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None && r.Name == null);
    }

    [Test]
    public async Task Job_WhenOwnerAndColleagueBothHaveProfiles_ShouldNameBothOnTheirOwnSpeakers()
    {
        var lena = await SignedAsync("lena", LENA);
        var (sam, client) = await PersonWithProfileAsync();
        ScriptVoices((7, Voice5(SharedShapes.Blend((SAM, 0.9)))), (3, Heard(Strong)), (5, Away(101)));

        var id = await RunAsync(client, "shared-job-both");

        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        rows.Single(r => r.Number == 1).Name.ShouldBe(NameOf(sam));
        rows.Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
        (await Voice.ReadVoiceUserIdAsync(id, 1)).ShouldBeNull();
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldNotBeNull();
    }

    [Test]
    public async Task Job_WhenSharedMatchingIsOff_ShouldNotAskForVoicesOrNameAnyone()
    {
        await SignedAsync("lena", LENA);
        await Voice.SetSharedAsync(false);
        var (_, sam) = await PersonAsync();
        ScriptVoices((3, Heard(Strong)));

        var id = await RunAsync(sam, "shared-job-off");

        CallsFor(id).ShouldHaveSingleItem().WantVoices.ShouldBeFalse();
        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.Name == null && r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task Job_WhenColleagueKeepsOwnRecordingsOnly_ShouldNotNameThem()
    {
        var email = $"own-only-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        await Voice.SeedProfileAsync(email, SharedShapes.Print(LENA), SpeakerModels.EMBEDDING_SHA);
        var (_, sam) = await PersonAsync();
        ScriptVoices((3, Heard(Strong)));

        var id = await RunAsync(sam, "shared-job-own-only");

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.Name == null && r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task Job_WhenColleagueDeclinedThisRecording_ShouldNotNameThem()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices();
        var id = await RunAsync(sam, "shared-job-declined");
        await Voice.SeedDeclineAsync(id, lena);
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, Away(101)));

        await IdentifyAgainAsync(sam, id);

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.Name == null && r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task Job_WhenMatchIsWeak_ShouldLeaveTheRowAndTheLogAlone()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Away()), (3, Heard(MatchRules.SharedMatchAt - 0.05)), (5, Away(101)));

        var id = await RunAsync(sam, "shared-job-weak");

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.Name == null && r.VoiceMatch == VoiceMatch.None && r.VoiceScore == null && r.VoiceModelSha == null);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
        var lenaId = (await Voice.ReadUserIdAsync(lena)).ToString();
        _log.Lines.ShouldContain(line => line.Contains(id.ToString(), StringComparison.OrdinalIgnoreCase));
        _log.Lines.ShouldNotContain(line => line.Contains(NameOf(lena), StringComparison.OrdinalIgnoreCase) || line.Contains(lenaId, StringComparison.OrdinalIgnoreCase));
    }

    [Test]
    public async Task Job_WhenTwoColleaguesAreWithinThePersonMargin_ShouldNameNeither()
    {
        await SignedAsync("lena", LENA);
        await SignedAsync("bob", BOB);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Away()), (3, Voice5(SharedShapes.Blend((LENA, Strong), (BOB, Strong - (MatchRules.PersonMargin / 2))))), (5, Away(101)));

        var id = await RunAsync(sam, "shared-job-two-close");

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(r => r.Name == null && r.VoiceMatch == VoiceMatch.None);
    }

    [Test]
    public async Task Job_WhenOneColleagueLeadsTheOtherByThePersonMargin_ShouldNameTheOneInFront()
    {
        var lena = await SignedAsync("lena", LENA);
        await SignedAsync("bob", BOB);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Away()), (3, Voice5(SharedShapes.Blend((LENA, Strong), (BOB, Strong - MatchRules.PersonMargin - 0.01)))), (5, Away(101)));

        var id = await RunAsync(sam, "shared-job-two-clear");

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
    }

    [Test]
    public async Task Job_WhenColleagueFitsTwoSpeakers_ShouldNameTheBetterOneOnly()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Heard(MatchRules.SharedMatchAt + 0.01)), (3, Heard(MatchRules.SharedMatchAt + 0.01 + MatchRules.Margin + 0.05)), (5, Away(101)));

        var id = await RunAsync(sam, "shared-job-two-speakers");

        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        rows.Where(r => r.Name == NameOf(lena)).ShouldHaveSingleItem().Number.ShouldBe(2);
    }

    [Test]
    public async Task Job_WhenAShortStretchAlsoFitsTheColleague_ShouldStillNameTheLongSpeaker()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        var shortAndStrong = new ClusterVoice(SharedShapes.Blend((LENA, 0.95)), MatchRules.MinSpeechMs - 1);
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, shortAndStrong));

        var id = await RunAsync(sam, "shared-job-short");

        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        rows.Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
        rows.Single(r => r.Number == 3).Name.ShouldBeNull();
    }

    [Test]
    public async Task Job_WhenColleaguesVoiceIsOnASpeakerNamedByHand_ShouldNotNameASecondSpeaker()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices();
        var id = await RunAsync(sam, "shared-job-hand-lena");
        await RenameAsync(sam, id, 1, "Mara");
        ScriptVoices((7, Heard(Strong + 0.2)), (3, Heard(Strong)), (5, Away(101)));

        await IdentifyAgainAsync(sam, id);

        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        rows.Single(r => r.Number == 1).Name.ShouldBe("Mara");
        rows.ShouldNotContain(r => r.Name == NameOf(lena));
    }

    [Test]
    public async Task Job_WhenSpeakerWasNamedByHand_ShouldKeepTheNameAndTakeNoMatch()
    {
        await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices();
        var id = await RunAsync(sam, "shared-job-hand-name");
        await RenameAsync(sam, id, 2, "Robert Lee");
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, Away(101)));

        await IdentifyAgainAsync(sam, id);

        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        row.Name.ShouldBe("Robert Lee");
        row.VoiceMatch.ShouldBe(VoiceMatch.None);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
    }

    [Test]
    public async Task Job_WhenOwnerConfirmedASpeaker_ShouldKeepItAndStillNameTheColleague()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonWithProfileAsync();
        ScriptVoices();
        var id = await RunAsync(sam, "shared-job-confirmed");
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Confirmed, 0.9);
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, Away(101)));

        await IdentifyAgainAsync(sam, id);

        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        rows.Single(r => r.Number == 1).VoiceMatch.ShouldBe(VoiceMatch.Confirmed);
        rows.Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
    }

    [Test]
    public async Task Job_WhenOwnerDeclinedASpeaker_ShouldNotLetAColleagueTakeIt()
    {
        await SignedAsync("lena", LENA);
        var (_, sam) = await PersonWithProfileAsync();
        ScriptVoices();
        var id = await RunAsync(sam, "shared-job-declined-speaker");
        await Voice.SetVoiceMatchAsync(id, 2, VoiceMatch.Declined, 0.8);
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, Away(101)));

        await IdentifyAgainAsync(sam, id);

        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        row.VoiceMatch.ShouldBe(VoiceMatch.Declined);
        row.Name.ShouldBeNull();
    }

    [Test]
    public async Task Job_WhenColleagueWinsTheSpeakerTheOwnersRulePicked_ShouldGiveItToTheColleague()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonWithProfileAsync();
        var ownerScore = Math.Max(MatchRules.MatchAt + 0.02, Strong - MatchRules.PersonMargin - 0.02);
        ScriptVoices((7, Away()), (3, Voice5(SharedShapes.Blend((LENA, Strong), (SAM, ownerScore)))), (5, Away(101)));

        var id = await RunAsync(sam, "shared-job-colleague-wins");

        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        rows.Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
        rows.ShouldNotContain(r => r.VoiceMatch == VoiceMatch.Suggested);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldNotBeNull();
    }

    [Test]
    public async Task Job_WhenAColleagueIsCloseToTheOwnerButNotWinning_ShouldOnlySuggestTheOwner()
    {
        await SignedAsync("lena", LENA);
        var (_, sam) = await PersonWithProfileAsync();
        var lenaScore = MatchRules.SharedMatchAt + 0.01;
        ScriptVoices((7, Away()), (3, Voice5(SharedShapes.Blend((LENA, lenaScore), (SAM, lenaScore + (MatchRules.PersonMargin / 2))))), (5, Away(101)));

        var id = await RunAsync(sam, "shared-job-colleague-close");

        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        row.VoiceMatch.ShouldBe(VoiceMatch.Suggested);
        row.Name.ShouldBeNull();
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
    }

    [Test]
    public async Task Job_WhenAColleagueJustUnderSharedMatchAtIsAheadOfTheOwner_ShouldKeepTheOwnerMatched()
    {
        await SignedAsync("lena", LENA);
        var (sam, client) = await PersonWithProfileAsync();
        var ownerScore = Math.Max(MatchRules.MatchAt + 0.02, MatchRules.SharedMatchAt - 0.05);
        ScriptVoices((7, Away()), (3, Voice5(SharedShapes.Blend((SAM, ownerScore), (LENA, MatchRules.SharedMatchAt - 0.01)))), (5, Away(101)));

        var id = await RunAsync(client, "shared-job-colleague-under");

        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        row.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        row.Name.ShouldBe(NameOf(sam));
    }

    [Test]
    public async Task IdentifyAgain_WhenColleagueStoppedMeanwhile_ShouldKeepTheNameAndNotLetAnotherColleagueTakeIt()
    {
        var lena = await SignedAsync("lena", LENA);
        await SignedAsync("bob", BOB);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Away()), (3, Voice5(SharedShapes.Blend((LENA, Strong + 0.1), (BOB, Strong - 0.05)))), (5, Away(101)));
        var id = await RunAsync(sam, "shared-job-stopped");
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
        await Arrange.StopAsync(lena);

        await IdentifyAgainAsync(sam, id);

        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        row.Name.ShouldBe(NameOf(lena));
        row.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(await Voice.ReadUserIdAsync(lena));
    }

    [Test]
    public async Task IdentifyAgain_WhenColleagueCanStillMatchButDoesNot_ShouldTakeTheNameOff()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, Away(101)));
        var id = await RunAsync(sam, "shared-job-not-found");
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
        ScriptVoices((7, Away()), (3, Away(102)), (5, Away(101)));

        await IdentifyAgainAsync(sam, id);

        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        row.Name.ShouldBeNull();
        row.VoiceMatch.ShouldBe(VoiceMatch.None);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
    }

    [Test]
    public async Task IdentifyAgain_WhenTheSwitchIsOffAfterMatching_ShouldKeepTheNames()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, Away(101)));
        var id = await RunAsync(sam, "shared-job-switch-off-later");
        await Voice.SetSharedAsync(false);

        await IdentifyAgainAsync(sam, id);

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
    }

    [Test]
    public async Task IdentifyAgain_WhenNoVoicesAreFoundAndColleagueCanStillMatch_ShouldTakeTheNameOff()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, Away(101)));
        var id = await RunAsync(sam, "shared-job-no-voices");
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
        ScriptVoices();

        await IdentifyAgainAsync(sam, id);

        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        row.Name.ShouldBeNull();
        row.VoiceMatch.ShouldBe(VoiceMatch.None);
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBeNull();
    }

    [Test]
    public async Task IdentifyAgain_WhenNoVoicesAreFoundAndColleagueStopped_ShouldKeepTheName()
    {
        var lena = await SignedAsync("lena", LENA);
        await SignedAsync("bob", BOB);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, Away(101)));
        var id = await RunAsync(sam, "shared-job-no-voices-stopped");
        await Arrange.StopAsync(lena);
        ScriptVoices();

        await IdentifyAgainAsync(sam, id);

        var row = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        row.Name.ShouldBe(NameOf(lena));
        (await Voice.ReadVoiceUserIdAsync(id, 2)).ShouldBe(await Voice.ReadUserIdAsync(lena));
    }

    [Test]
    public async Task IdentifyAgain_WhenASpeakerWithTheirVoiceWasMergedAway_ShouldStillNameTheLiveOne()
    {
        var lena = await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices();
        var id = await RunAsync(sam, "shared-job-merged-rival");
        var speakers = (await ReadSpeakersAsync(id)).Speakers;
        (await sam.PostAsJsonAsync($"/api/recordings/{id}/speakers/{speakers.Single(s => s.Number == 1).Id}/merge", new { intoSpeakerId = speakers.Single(s => s.Number == 3).Id })).EnsureSuccessStatusCode();
        ScriptVoices((7, Heard(Strong - 0.02)), (3, Heard(Strong)), (5, Away(101)));

        await IdentifyAgainAsync(sam, id);

        (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2).Name.ShouldBe(NameOf(lena));
    }

    [Test]
    public async Task Job_WhenAColleagueIsNamed_ShouldRaiseNoSpeakersNamed()
    {
        await SignedAsync("lena", LENA);
        var (_, sam) = await PersonAsync();
        ScriptVoices((7, Away()), (3, Heard(Strong)), (5, Away(101)));

        var id = await RunAsync(sam, "shared-job-no-webhook");

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldContain(r => r.VoiceMatch == VoiceMatch.Matched);
        _events.All.Where(e => e.RecordingId == id).ShouldNotContain(e => e.Type == EventTypes.SPEAKERS_NAMED);
    }

    private static string NameOf(string email) => email.Split('@')[0];

    private static ClusterVoice Voice5(float[] print) => new(print, 5600);

    // A voice that scores this with Lena's print and nobody else's.
    private static ClusterVoice Heard(double score) => Voice5(SharedShapes.Blend((LENA, score)));

    private static ClusterVoice Away(int dimension = 100) => Voice5(SharedShapes.Away(dimension));

    private void ScriptVoices(params (int Cluster, ClusterVoice Voice)[] voices) => Diarizer.ScriptVoices(voices);

    // A person with a profile who signed for shared matching; their email is returned.
    private async Task<string> SignedAsync(string name, int dimension)
    {
        var email = $"{name}-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        await Voice.SeedSharedProfileAsync(email, SharedShapes.Print(dimension), SpeakerModels.EMBEDDING_SHA);
        _signed.Add(email);
        return email;
    }

    private async Task<(string Email, HttpClient Client)> PersonAsync()
    {
        var email = $"sam-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        return (email, ClientFor(email));
    }

    private async Task<(string Email, HttpClient Client)> PersonWithProfileAsync()
    {
        var person = await PersonAsync();
        await Voice.SeedProfileAsync(person.Email, SharedShapes.Print(SAM), SpeakerModels.EMBEDDING_SHA);
        return person;
    }

    private static async Task<Guid> RunAsync(HttpClient client, string externalId)
    {
        var id = await CreateAsync(client, NewRequest(externalId));
        (await PutAudioAsync(client, id, new byte[2048])).EnsureSuccessStatusCode();
        await WaitUntilDoneAsync(client, id);
        return id;
    }

    private static async Task IdentifyAgainAsync(HttpClient client, Guid id)
    {
        (await client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes = true, expectedSpeakers = (int?)null })).EnsureSuccessStatusCode();
        await WaitUntilDoneAsync(client, id);
    }

    private static async Task WaitUntilDoneAsync(HttpClient client, Guid id)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        var state = string.Empty;
        try
        {
            while (state != "done" && state != "failed")
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
                state = (await JsonOf(await client.GetAsync($"/api/recordings/{id}")))!["speakers"]!["state"]!.GetValue<string>();
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below says where the run stayed.
        }

        state.ShouldBe("done");
    }

    private async Task RenameAsync(HttpClient client, Guid id, int number, string name)
    {
        var speaker = (await ReadSpeakersAsync(id)).Speakers.Single(s => s.Number == number);
        (await client.PatchAsJsonAsync($"/api/recordings/{id}/speakers/{speaker.Id}", new { name })).EnsureSuccessStatusCode();
    }
}
