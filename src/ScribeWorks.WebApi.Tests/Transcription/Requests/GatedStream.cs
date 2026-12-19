namespace ScribeWorks.WebApi.Tests.Transcription.Requests;

// An upload that sends its first byte and then waits, so a test can let other things happen while it is under way.
public sealed class GatedStream(byte[] bytes) : MemoryStream(bytes)
{
    private readonly TaskCompletionSource _reading = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _gate = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public Task Reading => _reading.Task;

    public void Open() => _gate.TrySetResult();

    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        if (Position == 0)
        {
            return await base.ReadAsync(buffer[..1], cancellationToken);
        }

        _reading.TrySetResult();
        await _gate.Task;
        return await base.ReadAsync(buffer, cancellationToken);
    }
}
