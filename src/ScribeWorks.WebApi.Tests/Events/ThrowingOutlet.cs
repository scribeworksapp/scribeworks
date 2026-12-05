using ScribeWorks.WebApi.Features.Events;

namespace ScribeWorks.WebApi.Tests.Events;

// An outlet that fails on every event, to prove the dispatcher still reaches the others.
public sealed class ThrowingOutlet : IEventOutlet
{
    public string Name => "throwing";

    public Task HandleAsync(RecordingEvent e, CancellationToken ct) => throw new InvalidOperationException("This outlet always fails.");
}
