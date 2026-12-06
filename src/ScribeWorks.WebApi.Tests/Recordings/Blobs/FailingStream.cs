namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

// Succeeds on the first read, then throws, so a save proves rollback after a partial write.
internal sealed class FailingStream(byte[] partial) : Stream
{
    private int _index;
    private bool _readOnce;

    public override bool CanRead => true;

    public override bool CanSeek => false;

    public override bool CanWrite => false;

    public override long Length => throw new NotSupportedException();

    public override long Position
    {
        get => throw new NotSupportedException();
        set => throw new NotSupportedException();
    }

    public override void Flush()
    {
    }

    public override int Read(byte[] buffer, int offset, int count)
    {
        if (_readOnce)
        {
            throw new IOException("Stream failed midway.");
        }

        var take = Math.Min(count, partial.Length - _index);
        if (take <= 0)
        {
            _readOnce = true;
            throw new IOException("Stream failed midway.");
        }

        Array.Copy(partial, _index, buffer, offset, take);
        _index += take;
        _readOnce = true;
        return take;
    }

    public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (buffer.Length == 0)
        {
            return new ValueTask<int>(0);
        }

        var scratch = new byte[buffer.Length];
        var read = Read(scratch, 0, buffer.Length);
        if (read > 0)
        {
            scratch.AsSpan(0, read).CopyTo(buffer.Span);
        }

        return new ValueTask<int>(read);
    }

    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

    public override void SetLength(long value) => throw new NotSupportedException();

    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
}