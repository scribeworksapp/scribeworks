using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Tests.Speakers.Kit;

namespace ScribeWorks.WebApi.Tests.Speakers;

// For the queue's tests: the diarizer and the saving step are both faked, and every test starts with a released gate, no
// scripted failure and one scripted turn.
public abstract class SpeakerJobsFixture : SpeakersApiFixture
{
    protected override bool UseFakeSpeakerResults => true;

    [SetUp]
    public void ResetFakes()
    {
        Diarizer.Release();
        Diarizer.ScriptProgress();
        Diarizer.Script(new Features.Speakers.Engine.SpeakerTurn(0, 4000, 0));
    }

    [TearDown]
    public void ReleaseTheGate() => Diarizer.Release();

    // The one place a wait is fine: a short, bounded loop on what the database says.
    protected async Task<SpeakersRead> WaitForAsync(Guid recordingId, Func<SpeakersRead, bool> condition)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        var read = await ReadSpeakersAsync(recordingId);
        try
        {
            while (!condition(read))
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
                read = await ReadSpeakersAsync(recordingId);
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below says where the recording stayed.
        }

        condition(read).ShouldBeTrue($"the recording stayed {read.State} at {read.Progress}%");
        return read;
    }

    // A run starts as soon as audio arrives. A test about something else lets it settle first.
    protected Task<SpeakersRead> WaitUntilIdleAsync(Guid recordingId) => WaitForAsync(recordingId, r => r.State is not (SpeakersState.Queued or SpeakersState.Running));

    // Waits for a run to stop at the held gate.
    protected async Task WaitUntilHeldAsync()
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        try
        {
            while (!Diarizer.WhenHeld.IsCompleted)
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below fails.
        }

        Diarizer.WhenHeld.IsCompleted.ShouldBeTrue("no run reached the held gate");
    }

    protected Task<SpeakersRead> WaitForStateAsync(Guid recordingId, SpeakersState state) => WaitForAsync(recordingId, r => r.State == state);

    protected async Task<Guid> CreateWithAudioAsync(string externalId)
    {
        var id = await CreateAsync(Client, NewRequest(externalId));
        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();
        return id;
    }

    // A recording that has been through a run, so it is idle.
    protected async Task<Guid> CreateSettledAsync(string externalId)
    {
        var id = await CreateWithAudioAsync(externalId);
        await WaitForStateAsync(id, SpeakersState.Done);
        return id;
    }

    // The runs the diarizer was given for this recording's audio, in order.
    protected IReadOnlyList<DiarizeCall> CallsFor(Guid recordingId) => [.. Diarizer.Calls.Where(c => c.AudioPath.Contains(recordingId.ToString("N")))];

    protected async Task<System.Text.Json.Nodes.JsonNode> SpeakersViewOfAsync(Guid recordingId)
        => (await JsonOf(await Client.GetAsync($"/api/recordings/{recordingId}")))!["speakers"]!;
}
