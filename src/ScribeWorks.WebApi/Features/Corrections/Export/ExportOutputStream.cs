namespace ScribeWorks.WebApi.Features.Corrections.Export;

// A write-only, non-seekable stream over the response body. .NET 10's ZipArchive still writes an entry's data descriptor (and a
// deflate stream's last block) synchronously on a stream like this, even from DisposeAsync, and Kestrel refuses synchronous writes
// and AllowSynchronousIO stays off. So a synchronous Write is held in memory, a synchronous Flush does nothing, and the next
// WriteAsync or FlushAsync sends what is held first, in order. The writer flushes after each entry and after the archive.
// AG0022 asks for one version of a method, but Stream's synchronous members are what the zip library calls, and holding them is the point.
#pragma warning disable AG0022
public sealed class ExportOutputStream(Stream inner) : Stream
{
    private readonly MemoryStream _pending = new();

    public override bool CanRead => false;

    public override bool CanSeek => false;

    public override bool CanWrite => true;

    public override long Length => throw new NotSupportedException();

    public override long Position
    {
        get => throw new NotSupportedException();
        set => throw new NotSupportedException();
    }

    public override void Write(byte[] buffer, int offset, int count) => _pending.Write(buffer, offset, count);

    public override void Write(ReadOnlySpan<byte> buffer) => _pending.Write(buffer);

    public override void Flush()
    {
        // Held bytes go out on the next asynchronous call; a synchronous flush has nowhere to send them.
    }

    public override async Task FlushAsync(CancellationToken cancellationToken)
    {
        await SendPendingAsync(cancellationToken);
        await inner.FlushAsync(cancellationToken);
    }

    public override async Task WriteAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken)
        => await WriteAsync(buffer.AsMemory(offset, count), cancellationToken);

    public override async ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken cancellationToken = default)
    {
        await SendPendingAsync(cancellationToken);
        await inner.WriteAsync(buffer, cancellationToken);
    }

    public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

    public override void SetLength(long value) => throw new NotSupportedException();

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _pending.Dispose();
        }

        base.Dispose(disposing);
    }

    private async Task SendPendingAsync(CancellationToken cancellationToken)
    {
        if (_pending.Length == 0)
        {
            return;
        }

        var held = _pending.ToArray();
        _pending.SetLength(0);
        await inner.WriteAsync(held, cancellationToken);
    }
}
#pragma warning restore AG0022
