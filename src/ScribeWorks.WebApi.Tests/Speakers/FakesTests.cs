using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

[TestFixture]
public class FakesTests : SpeakersApiFixture
{
    protected override bool UseFakeSpeakerResults => true;

    private static readonly Progress<int> NoProgress = new();

    [Test]
    public void Fixture_ShouldPutTheFakesInPlaceOfTheRealOnes()
    {
        using var scope = Factory.Services.CreateScope();

        scope.ServiceProvider.GetRequiredService<ISpeakerDiarizer>().ShouldBeSameAs(Diarizer);
        scope.ServiceProvider.GetRequiredService<ISpeakerResults>().ShouldBeSameAs(Results);
    }

    [Test]
    public async Task Diarizer_ShouldReturnScriptedTurnsAndNoteTheCall()
    {
        var diarizer = new FakeSpeakerDiarizer();
        diarizer.Script(new SpeakerTurn(0, 4000, 0), new SpeakerTurn(4000, 9000, 1));
        var reported = new List<int>();
        diarizer.ScriptProgress(25, 100);

        var diarization = await diarizer.DiarizeAsync("/audio/a.m4a", 2, true, new SyncProgress(reported), CancellationToken.None);

        diarization.Turns.ShouldBe([new SpeakerTurn(0, 4000, 0), new SpeakerTurn(4000, 9000, 1)]);
        diarization.Voices.ShouldBeEmpty();
        reported.ShouldBe([25, 100]);
        diarizer.Calls.ShouldBe([new DiarizeCall("/audio/a.m4a", 2, true)]);
    }

    [Test]
    public async Task FakeDiarizer_WithScriptedVoices_ShouldReturnThemOnlyWhenAsked()
    {
        var diarizer = new FakeSpeakerDiarizer();
        var voice = new ClusterVoice([0.6f, 0.8f], 5000);
        diarizer.Script(new SpeakerTurn(0, 4000, 0));
        diarizer.ScriptVoices((0, voice));

        var asked = await diarizer.DiarizeAsync("/audio/a.m4a", null, true, NoProgress, CancellationToken.None);
        var notAsked = await diarizer.DiarizeAsync("/audio/a.m4a", null, false, NoProgress, CancellationToken.None);

        asked.Voices.ShouldBe(new Dictionary<int, ClusterVoice> { [0] = voice });
        notAsked.Voices.ShouldBeEmpty();
    }

    [Test]
    public async Task VoiceReader_ShouldReturnTheVoicesScriptedForTheKeyAndNoteTheKey()
    {
        var reader = new FakeSpeakerVoiceReader();
        var voice = new ClusterVoice([1f, 0f], 6000);
        reader.Script("blob-a", (2, voice));
        IReadOnlyDictionary<int, IReadOnlyList<SpeakerTurn>> turns = new Dictionary<int, IReadOnlyList<SpeakerTurn>> { [2] = [new SpeakerTurn(0, 6000, 2)] };

        var known = await reader.VoicesAsync("blob-a", turns, CancellationToken.None);
        var unknown = await reader.VoicesAsync("blob-b", turns, CancellationToken.None);

        known.ShouldBe(new Dictionary<int, ClusterVoice> { [2] = voice });
        unknown.ShouldBeEmpty();
        reader.Asked.ShouldBe(["blob-a", "blob-b"]);
    }

    [Test]
    public async Task VoiceReader_WhenAFailureIsScripted_ShouldThrowIt()
    {
        var reader = new FakeSpeakerVoiceReader();
        reader.ScriptFailure(new InvalidOperationException("no engine"));

        var thrown = await Should.ThrowAsync<InvalidOperationException>(() => reader.VoicesAsync("blob-a", new Dictionary<int, IReadOnlyList<SpeakerTurn>>(), CancellationToken.None));

        thrown.Message.ShouldBe("no engine");
        reader.Asked.ShouldBe(["blob-a"]);
    }

    [Test]
    public async Task Diarizer_WhenAFailureIsScripted_ShouldThrowItsMessage()
    {
        var diarizer = new FakeSpeakerDiarizer();
        diarizer.ScriptFailure("The server ran out of memory.");

        var thrown = await Should.ThrowAsync<DiarizationException>(() => diarizer.DiarizeAsync("/audio/a.m4a", null, false, NoProgress, CancellationToken.None));

        thrown.UserMessage.ShouldBe("The server ran out of memory.");
    }

    [Test, CancelAfter(10000)]
    public async Task Diarizer_WhenHeld_ShouldWaitAtTheGateUntilReleased()
    {
        var diarizer = new FakeSpeakerDiarizer();
        diarizer.Script(new SpeakerTurn(0, 1000, 0));
        diarizer.Hold();

        var run = diarizer.DiarizeAsync("/audio/a.m4a", null, false, NoProgress, CancellationToken.None);
        await diarizer.WhenHeld;
        run.IsCompleted.ShouldBeFalse();
        diarizer.Release();

        (await run).Turns.ShouldBe([new SpeakerTurn(0, 1000, 0)]);
    }

    [Test, CancelAfter(10000)]
    public async Task Diarizer_WhenHeldAndCancelled_ShouldStop()
    {
        var diarizer = new FakeSpeakerDiarizer();
        diarizer.Hold();
        using var cancel = new CancellationTokenSource();

        var run = diarizer.DiarizeAsync("/audio/a.m4a", null, false, NoProgress, cancel.Token);
        await diarizer.WhenHeld;
        await cancel.CancelAsync();

        await Should.ThrowAsync<OperationCanceledException>(() => run);
    }

    [Test]
    public async Task Results_ShouldRecordItsCalls()
    {
        var results = new FakeSpeakerResults();
        var recordingId = Guid.NewGuid();
        SpeakerTurn[] turns = [new(0, 1000, 0)];

        await results.ApplyAsync(recordingId, turns, keepFixes: true);

        results.Calls.ShouldBe([new ApplyCall(recordingId, turns, true)]);
    }

    private sealed class SyncProgress(List<int> into) : IProgress<int>
    {
        public void Report(int value) => into.Add(value);
    }
}
