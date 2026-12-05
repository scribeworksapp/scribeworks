namespace ScribeWorks.WebApi.Features.Events;

// Somewhere an event goes, such as webhooks or live updates (contract H1). Register one per-request or transient: the
// dispatcher opens a DI scope per event and calls every outlet in it.
public interface IEventOutlet
{
    string Name { get; }

    Task HandleAsync(RecordingEvent e, CancellationToken ct);
}
