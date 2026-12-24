using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Transcription;

namespace ScribeWorks.WebApi.Tests.Transcription.Seams;

// A speakers run takes HeavyJobGate, so it never overlaps a transcription run on the same instance.
[TestFixture]
public class SpeakerRunnerGateTests : TranscriptionFixture
{
    [Test]
    public async Task SpeakerRun_WhileAnotherHeavyJobHoldsTheGate_ShouldWaitForItThenRun()
    {
        var gate = Factory.Services.GetRequiredService<HeavyJobGate>();
        var hold = await gate.EnterAsync(CancellationToken.None);
        Guid id;
        try
        {
            id = await CreateAsync(Client, NewRequest("gate-1"));
            (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();

            // Several looks over a third of a second: the run must still be waiting at the gate on every one.
            using var looks = new PeriodicTimer(TimeSpan.FromMilliseconds(30));
            for (var look = 0; look < 10; look++)
            {
                await looks.WaitForNextTickAsync();
                (await ReadSpeakersAsync(id)).State.ShouldBe(SpeakersState.Queued);
                Diarizer.Calls.ShouldBeEmpty();
            }
        }
        finally
        {
            hold.Dispose();
        }

        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        while ((await ReadSpeakersAsync(id)).State != SpeakersState.Done)
        {
            await ticks.WaitForNextTickAsync(deadline.Token);
        }

        Diarizer.Calls.Count.ShouldBe(1);
    }
}
