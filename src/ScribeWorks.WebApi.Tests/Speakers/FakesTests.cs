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
