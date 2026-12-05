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
}
