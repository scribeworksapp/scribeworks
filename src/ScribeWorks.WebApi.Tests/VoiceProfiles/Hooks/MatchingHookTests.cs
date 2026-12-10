using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Hooks;

// The speaker job's calls into owner matching: ask before diarizing, hand over the cluster map and the voices inside the run's
// transaction, and fail the run (keeping the earlier speakers) when matching throws.
[TestFixture]
public class MatchingHookTests : VoiceJobsFixture
{
    protected override bool UseRecordingMatching => true;

    // Three lines at 0-4.2 s, 4.2-9.8 s and the last second: one voice each. Cluster 7 is said first so cluster and Number differ.
    private static readonly SpeakerTurn[] ThreeVoices = [new(0, 4200, 7), new(4200, 9800, 3), new(3_722_000, 3_723_000, 5)];

    private static readonly ClusterVoice SevenVoice = new([1f, 0f], 4200);
    private static readonly ClusterVoice ThreeVoice = new([0f, 1f], 5600);

    [SetUp]
    public void ResetMatching()
    {
        Matching.ScriptWantsVoices(false);
        Matching.ScriptFailure(null);
        Diarizer.Script(ThreeVoices);
        Diarizer.ScriptVoices((7, SevenVoice), (3, ThreeVoice));
    }

    [Test]
    public async Task Job_WhenMatchingWantsVoices_ShouldAskTheDiarizerForThem()
    {
        Matching.ScriptWantsVoices(true);

        var id = await CreateWithAudioAsync("hook-wants");

        await WaitForStateAsync(id, SpeakersState.Done);
        Matching.AskedFor(id).ShouldBe([id]);
        CallsFor(id).ShouldHaveSingleItem().WantVoices.ShouldBeTrue();
    }

    [Test]
    public async Task Job_WhenMatchingWantsNoVoices_ShouldPassWantVoicesFalse()
    {
        var id = await CreateWithAudioAsync("hook-wants-none");

        await WaitForStateAsync(id, SpeakersState.Done);
        Matching.AskedFor(id).ShouldBe([id]);
        CallsFor(id).ShouldHaveSingleItem().WantVoices.ShouldBeFalse();
        Matching.AppliedTo(id).ShouldHaveSingleItem().Voices.ShouldBeEmpty();
    }

    [Test]
    public async Task Job_ShouldHandMatchingTheNumberMapAndTheScriptedVoices()
    {
        Matching.ScriptWantsVoices(true);

        var id = await CreateWithAudioAsync("hook-map");

        var read = await WaitForStateAsync(id, SpeakersState.Done);
        var applied = Matching.AppliedTo(id).ShouldHaveSingleItem();
        applied.RecordingId.ShouldBe(id);
        var numbers = read.Segments.ToDictionary(s => s.Index, s => s.EffectiveNumber);
        applied.NumberOfCluster.ShouldBe(new Dictionary<int, int> { [7] = numbers[0]!.Value, [3] = numbers[1]!.Value, [5] = numbers[2]!.Value });
        applied.Voices.ShouldBe(new Dictionary<int, ClusterVoice> { [7] = SevenVoice, [3] = ThreeVoice });
    }

    [Test]
    public async Task Job_WhenMatchingThrows_ShouldFailTheRunAndKeepTheEarlierSpeakers()
    {
        var id = await CreateSettledAsync("hook-throws");
        var before = (await ReadSpeakersAsync(id)).Speakers.Select(s => (s.Id, s.Number)).ToList();
        before.Count.ShouldBe(3);
        Matching.ScriptFailure(new InvalidOperationException("matching broke"));
        Diarizer.Script(new SpeakerTurn(0, 9800, 1));

        (await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes = false })).EnsureSuccessStatusCode();

        var read = await WaitForStateAsync(id, SpeakersState.Failed);
        read.Error.ShouldBe("Something went wrong while finding speakers. Try again.");
        Matching.AppliedTo(id).Count.ShouldBe(2);
        read.Speakers.Select(s => (s.Id, s.Number)).ToList().ShouldBe(before);
        (await SpeakersViewOfAsync(id))["rows"]!.AsArray().Count.ShouldBe(3);
    }
}
