namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

// Fails after writing some bytes, for save rollback tests.
internal sealed class FailingStream(byte[] partial) : Stream
{
    private int _index;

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
        if (_index >= partial.Length)
        {
            throw new IOException("Stream failed midway.");
        }

        var take = Math.Min(count, partial.Length - _index);
        Array.Copy(partial, _index, buffer, offset, take);
        _index += take;
        if (_index >= partial.Length)
        {
            throw new IOException("Stream failed midway.");
        }

        return take;
    }

    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

    public override void SetLength(long value) => throw new NotSupportedException();

    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
}