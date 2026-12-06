using System.Threading.Channels;
using ScribeWorks.WebApi.Features.Events;

namespace ScribeWorks.WebApi.Tests.Events;

// An outlet that keeps every event it is handed, in order, for a test to read back.
public sealed class CapturingOutlet : IEventOutlet
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

    private readonly Channel<RecordingEvent> _events = Channel.CreateUnbounded<RecordingEvent>();

    public string Name => "capturing";

    public Task HandleAsync(RecordingEvent e, CancellationToken ct) => _events.Writer.WriteAsync(e, ct).AsTask();

    // Drops anything left over, so a test that failed midway can't leave events for the next one.
    public void Clear()
    {
        while (_events.Reader.TryRead(out _))
        {
            // Read and dropped.
        }
    }

    // The next event handed to this outlet, or a timeout if none comes.
    public async Task<RecordingEvent> NextAsync()
    {
        using var cancel = new CancellationTokenSource(Timeout);
        return await _events.Reader.ReadAsync(cancel.Token);
    }

    // The next event about this recording, skipping any about others. Creating a recording raises two events, and a test
    // that reads only the first can leave the second to arrive after the next test's Clear(), so read by recording.
    public async Task<RecordingEvent> NextForAsync(Guid recordingId)
    {
        using var cancel = new CancellationTokenSource(Timeout);
        while (true)
        {
            var e = await _events.Reader.ReadAsync(cancel.Token);
            if (e.RecordingId == recordingId)
            {
                return e;
            }
        }
    }
}
