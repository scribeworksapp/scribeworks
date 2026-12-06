using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

// D22: the recording's owner is told on each state change and on every ten percent of progress.
[TestFixture]
public class JobLiveEventsTests : SpeakerJobsFixture
{
    // What creating the recording and uploading its audio send on their own: transcript.ready at create (through the bus)
    // and recordingChanged on the first audio (D33: recording.uploaded rides with the transcript, so it adds none).
    private const int OTHER_EVENTS = 2;

    private readonly RecordingLiveEvents _live = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddSingleton<ILiveEvents>(_live);
    };

    [Test]
    public async Task Job_WhenItRuns_ShouldTellTheOwnerOnQueuedRunningEachTenPercentAndDone()
    {
        Diarizer.ScriptProgress(5, 9, 10, 15, 19, 20);

        var id = await CreateWithAudioAsync("live-done");
        await WaitForStateAsync(id, SpeakersState.Done);

        // Queued, running, 10%, 20%, done. 5, 9, 15 and 19 cross no ten-percent step.
        (await EventCountAsync(id, 5 + OTHER_EVENTS)).ShouldBe(5 + OTHER_EVENTS);
    }

    [Test]
    public async Task Job_WhenItFails_ShouldTellTheOwnerOnQueuedRunningAndFailed()
    {
        Diarizer.ScriptFailure("The audio is too short to tell voices apart.");

        var id = await CreateWithAudioAsync("live-failed");
        await WaitForStateAsync(id, SpeakersState.Failed);

        (await EventCountAsync(id, 3 + OTHER_EVENTS)).ShouldBe(3 + OTHER_EVENTS);
    }

    [Test]
    public async Task Identify_ShouldTellTheOwnerItWasQueued()
    {
        var id = await CreateSettledAsync("live-identify");
        var before = await SettledEventCountAsync(id);

        (await Client.PostAsJsonAsync($"/api/recordings/{id}/speakers/identify", new { keepFixes = false, expectedSpeakers = (int?)null })).EnsureSuccessStatusCode();
        await WaitForStateAsync(id, SpeakersState.Done);

        (await EventCountAsync(id, before + 3)).ShouldBe(before + 3);
    }

    // The bus delivers the upload's own events a moment after the request, so the count is waited for, then held exact.
    private async Task<int> EventCountAsync(Guid recordingId, int expected)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        try
        {
            while (EventsFor(recordingId).Count < expected)
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below says how many were sent.
        }

        return EventsFor(recordingId).Count;
    }

    // After a first run: the upload's own events (OTHER_EVENTS) plus queued, running and done.
    private async Task<int> SettledEventCountAsync(Guid recordingId)
    {
        return await EventCountAsync(recordingId, 3 + OTHER_EVENTS);
    }

    private IReadOnlyList<Guid> EventsFor(Guid recordingId)
        => [.. _live.Sent.Where(s => s.Event is RecordingChanged changed && changed.RecordingId == recordingId).Select(s => s.UserId)];
}
