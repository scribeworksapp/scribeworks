using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Matching;

// Owner matching on a server speaker run: the owner's voice is found among the speakers the diarizer made, and only the owner's.
[TestFixture]
public class MatchingJobTests : VoiceJobsFixture
{
    // Three lines at 0-4.2 s, 4.2-9.8 s and the last second: clusters 7, 3 and 5, which become speakers 1, 2 and 3.
    private static readonly SpeakerTurn[] ThreeVoices = [new(0, 4200, 7), new(4200, 9800, 3), new(3_722_000, 3_723_000, 5)];

    private static readonly float[] OwnerPrint = FakeVoiceEmbedder.PrintOf(5);

    private readonly CapturingRecordingEvents _events = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddSingleton<IRecordingEvents>(_events);
    };

    [SetUp]
    public async Task ArrangeTheSwitchAndTheVoices()
    {
        await Voice.SetSwitchAsync(true);
        Diarizer.Script(ThreeVoices);
        ScriptVoices(Other(7), Owner(3), Other(5));
    }

    [Test]
    public async Task Job_WhenSwitchOff_ShouldNotAskForVoices()
    {
        var (_, client) = await PersonWithProfileAsync();
        await Voice.SetSwitchAsync(false);

        var id = await RunAsync(client, "job-off");

        CallsFor(id).ShouldHaveSingleItem().WantVoices.ShouldBeFalse();
        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(s => s.VoiceMatch == VoiceMatch.None && s.Name == null);
    }

    [Test]
    public async Task Job_WhenProfileOtherModelOldConsentOrChangedPolicy_ShouldMatchNothing()
    {
        var cases = new (string Why, Func<string, Task> Seed)[]
        {
            ("another model", email => Voice.SeedProfileAsync(email, OwnerPrint, new string('a', 64))),
            ("old consent", email => Voice.SeedProfileAsync(email, OwnerPrint, SpeakerModels.EMBEDDING_SHA, consentVersion: "0")),
            ("changed policy", email => Voice.SeedProfileAsync(email, OwnerPrint, SpeakerModels.EMBEDDING_SHA, policyUrl: "https://example.com/an-older-policy")),
        };

        foreach (var (why, seed) in cases)
        {
            var (email, client) = await PersonAsync();
            await seed(email);

            var id = await RunAsync(client, $"job-unusable-{why.Replace(' ', '-')}");

            CallsFor(id).ShouldHaveSingleItem().WantVoices.ShouldBeFalse(why);
            (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(s => s.VoiceMatch == VoiceMatch.None && s.Name == null, why);
        }
    }

    [Test]
    public async Task Job_WhenMatched_ShouldNameAnUnnamedSpeakerAndStoreScoreAndSha()
    {
        var (email, client) = await PersonWithProfileAsync();

        var id = await RunAsync(client, "job-matched");

        CallsFor(id).ShouldHaveSingleItem().WantVoices.ShouldBeTrue();
        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        var owner = rows.Single(r => r.Number == 2);
        owner.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        owner.Name.ShouldBe(NameOf(email));
        owner.VoiceScore.ShouldNotBeNull().ShouldBe(1.0, 1e-6);
        owner.VoiceModelSha.ShouldBe(SpeakerModels.EMBEDDING_SHA);
        rows.Where(r => r.Number != 2).ShouldAllBe(r => r.VoiceMatch == VoiceMatch.None && r.Name == null && r.VoiceScore == null && r.VoiceModelSha == null);
    }

    [Test]
    public async Task IdentifyAgain_WhenHandNamedSpeakerScoresAsOwner_ShouldLeaveMatchNone()
    {
        var (_, client) = await PersonWithProfileAsync();
        ScriptVoices();
        var id = await RunAsync(client, "named-never-suggested");
        await RenameAsync(client, id, 2, "Mara Okafor");
        ScriptVoices(Other(7), Owner(3), Other(5));

        await IdentifyAgainAsync(client, id, keepFixes: true);

        var mara = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        mara.Name.ShouldBe("Mara Okafor");
        mara.VoiceMatch.ShouldBe(VoiceMatch.None);
        mara.VoiceScore.ShouldBeNull();
        mara.VoiceModelSha.ShouldBeNull();
    }

    [Test]
    public async Task Job_ShouldNeverRenameAHandNamedSpeaker()
    {
        var (_, client) = await PersonWithProfileAsync();
        ScriptVoices();
        var id = await RunAsync(client, "job-hand-named");
        await RenameAsync(client, id, 2, "Mara");
        ScriptVoices(Other(7), Owner(3), Other(5));

        await IdentifyAgainAsync(client, id, keepFixes: true);

        var owner = (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2);
        owner.Name.ShouldBe("Mara");
        owner.VoiceMatch.ShouldBe(VoiceMatch.None);
        owner.VoiceScore.ShouldBeNull();
        owner.VoiceModelSha.ShouldBeNull();
    }

    [Test]
    public async Task Job_ShouldRaiseNoSpeakersNamed()
    {
        var (_, client) = await PersonWithProfileAsync();

        var id = await RunAsync(client, "job-no-webhook");

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldContain(r => r.VoiceMatch == VoiceMatch.Matched);
        _events.All.Where(e => e.RecordingId == id).ShouldNotContain(e => e.Type == EventTypes.SPEAKERS_NAMED);

        // The double does see a hand rename, so the empty list above means something.
        await RenameAsync(client, id, 1, "Lena");
        _events.All.Where(e => e.RecordingId == id).ShouldContain(e => e.Type == EventTypes.SPEAKERS_NAMED);
    }

    [Test]
    public async Task Job_IdentifyAgainKeepingFixes_ShouldKeepDeclinedAndConfirmed()
    {
        var (_, client) = await PersonWithProfileAsync();
        ScriptVoices();
        var id = await RunAsync(client, "job-keep-fixes");
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Confirmed, 0.9);
        await Voice.SetVoiceMatchAsync(id, 2, VoiceMatch.Declined, 0.8);
        // The owner's voice is in the third speaker, who would be Matched but for the one the person confirmed.
        ScriptVoices(Other(7), Other(3), Owner(5));

        await IdentifyAgainAsync(client, id, keepFixes: true);

        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        rows.Single(r => r.Number == 1).VoiceMatch.ShouldBe(VoiceMatch.Confirmed);
        rows.Single(r => r.Number == 1).VoiceScore.ShouldBe(0.9);
        rows.Single(r => r.Number == 2).VoiceMatch.ShouldBe(VoiceMatch.Declined);
        rows.Single(r => r.Number == 2).VoiceScore.ShouldBe(0.8);
        rows.Single(r => r.Number == 3).VoiceMatch.ShouldBe(VoiceMatch.Suggested);
        rows.Single(r => r.Number == 3).Name.ShouldBeNull();
    }

    [Test]
    public async Task Job_WhenMatchMovesToAnotherSpeaker_ShouldClearTheOldMatchAndItsName()
    {
        var (email, client) = await PersonWithProfileAsync();
        var id = await RunAsync(client, "job-moves");
        (await Voice.ReadSpeakerMatchesAsync(id)).Single(r => r.Number == 2).VoiceMatch.ShouldBe(VoiceMatch.Matched);
        ScriptVoices(Owner(7), Other(3), Other(5));

        await IdentifyAgainAsync(client, id, keepFixes: true);

        var rows = await Voice.ReadSpeakerMatchesAsync(id);
        var now = rows.Single(r => r.Number == 1);
        now.VoiceMatch.ShouldBe(VoiceMatch.Matched);
        now.Name.ShouldBe(NameOf(email));
        var before = rows.Single(r => r.Number == 2);
        before.VoiceMatch.ShouldBe(VoiceMatch.None);
        before.Name.ShouldBeNull();
        before.VoiceScore.ShouldBeNull();
        before.VoiceModelSha.ShouldBeNull();
    }

    [Test]
    public async Task Job_ShouldNeverReadAnotherPersonsProfile()
    {
        await PersonWithProfileAsync();
        var (_, owner) = await PersonAsync();

        var id = await RunAsync(owner, "job-not-yours");

        CallsFor(id).ShouldHaveSingleItem().WantVoices.ShouldBeFalse();
        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(s => s.VoiceMatch == VoiceMatch.None && s.Name == null);
    }

    [Test]
    public async Task Job_WhenProfileDeleted_ShouldClearMatchedAndSuggested()
    {
        // The person has no profile (a deleted one leaves the same state), but an earlier run left a claim on two speakers.
        var (_, client) = await PersonAsync();
        ScriptVoices();
        var id = await RunAsync(client, "job-deleted");
        await Voice.SetVoiceMatchAsync(id, 1, VoiceMatch.Matched, 0.9);
        await Voice.SetVoiceMatchAsync(id, 2, VoiceMatch.Suggested, 0.4);

        await IdentifyAgainAsync(client, id, keepFixes: true);

        (await Voice.ReadSpeakerMatchesAsync(id)).ShouldAllBe(s => s.VoiceMatch == VoiceMatch.None && s.VoiceScore == null && s.VoiceModelSha == null);
    }

    private static string NameOf(string email) => email.Split('@')[0];

    // The voice of the owner (print 5) and of somebody else, each with enough speech to be Matched.
    private static (int Cluster, ClusterVoice Voice) Owner(int cluster) => (cluster, new ClusterVoice(OwnerPrint, 5600));

    private static (int Cluster, ClusterVoice Voice) Other(int cluster) => (cluster, new ClusterVoice(FakeVoiceEmbedder.PrintOf(40 + cluster), 5000));

    private void ScriptVoices(params (int Cluster, ClusterVoice Voice)[] voices) => Diarizer.ScriptVoices(voices);

    private async Task<(string Email, HttpClient Client)> PersonAsync()
    {
        var email = $"matching-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        return (email, ClientFor(email));
    }

    private async Task<(string Email, HttpClient Client)> PersonWithProfileAsync()
    {
        var person = await PersonAsync();
        await Voice.SeedProfileAsync(person.Email, OwnerPrint, SpeakerModels.EMBEDDING_SHA);
        return person;
    }

    private static async Task<Guid> RunAsync(HttpClient client, string externalId)
    {
        var id = await CreateAsync(client, NewRequest(externalId));
        (await PutAudioAsync(client, id, new byte[2048])).EnsureSuccessStatusCode();
        await WaitUntilDoneAsync(client, id);
        return id;
    }

    private async Task IdentifyAgainAsync(HttpClient client, Guid id, bool keepFixes)
    {
        (await client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes, expectedSpeakers = (int?)null })).EnsureSuccessStatusCode();
        await WaitUntilDoneAsync(client, id);
    }

    // The run is queued before Identify answers, so "done" after it is the new run's. Read through the API: the fixture's own
    // read takes the speakers and the lines in two steps, which a run in progress can come between.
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
