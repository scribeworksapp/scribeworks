using System.Net;
using Amazon.S3;
using Amazon.S3.Model;

namespace ScribeWorks.WebApi.Features.Recordings.Blobs;

// A seekable view of one S3 object version: Seek and Position do no I/O; the first read after a seek opens one ranged GET
// with If-Match on the HEAD ETag; that response is read until the next seek.
internal sealed class S3RangedBlobStream : Stream
{
    private readonly AmazonS3Client _client;
    private readonly string _bucket;
    private readonly string _objectKey;
    private readonly string _etag;
    private readonly long _length;

    private long _position;
    private GetObjectResponse? _current;
    private bool _disposed;

    public S3RangedBlobStream(
        AmazonS3Client client,
        string bucket,
        string objectKey,
        string etag,
        long length)
    {
        _client = client;
        _bucket = bucket;
        _objectKey = objectKey;
        _etag = etag;
        _length = length;
    }

    public override bool CanRead => !_disposed;

    public override bool CanSeek => !_disposed;

    public override bool CanWrite => false;

    public override long Length => _length;

    public override long Position
    {
        get => _position;
        set => Seek(value, SeekOrigin.Begin);
    }

    public override void Flush()
    {
        // Read-only.
    }

    public override int Read(byte[] buffer, int offset, int count)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (count == 0)
        {
            return 0;
        }

        return ReadAsync(buffer.AsMemory(offset, count), CancellationToken.None).AsTask().GetAwaiter().GetResult();
    }

    public override long Seek(long offset, SeekOrigin origin)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        var next = origin switch
        {
            SeekOrigin.Begin => offset,
            SeekOrigin.Current => _position + offset,
            SeekOrigin.End => _length + offset,
            _ => throw new ArgumentException("Invalid seek origin.", nameof(origin)),
        };
        if (next < 0)
        {
            throw new IOException("An attempt was made to move the position before the beginning of the stream.");
        }

        if (next != _position)
        {
            CloseCurrent();
            _position = next;
        }

        return _position;
    }

    public override void SetLength(long value) => throw new NotSupportedException();

    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken)
        => ReadMemoryAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

    public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        => ReadMemoryAsync(buffer, cancellationToken);

    protected override void Dispose(bool disposing)
    {
        if (disposing && !_disposed)
        {
            _disposed = true;
            CloseCurrent();
        }

        base.Dispose(disposing);
    }

    private async ValueTask<int> ReadMemoryAsync(Memory<byte> buffer, CancellationToken cancellationToken)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        cancellationToken.ThrowIfCancellationRequested();
        if (buffer.Length == 0)
        {
            return 0;
        }

        if (_position >= _length)
        {
            return 0;
        }

        if (_current is null)
        {
            try
            {
                var response = await _client.GetObjectAsync(RangedRequest(), cancellationToken).ConfigureAwait(false);
                _current = response;
                cancellationToken.ThrowIfCancellationRequested();
            }
            catch (OperationCanceledException)
            {
                CloseCurrent();
                throw;
            }
            catch (Exception exception)
            {
                CloseCurrent();
                throw MapGetException(exception);
            }
        }

        try
        {
            var read = await _current.ResponseStream.ReadAsync(buffer, cancellationToken).ConfigureAwait(false);
            _position += read;
            return read;
        }
        catch
        {
            CloseCurrent();
            throw;
        }
    }

    private GetObjectRequest RangedRequest() => new()
    {
        BucketName = _bucket,
        Key = _objectKey,
        EtagToMatch = _etag,
        ByteRange = new ByteRange($"bytes={_position}-"),
    };

    private static Exception MapGetException(Exception exception)
        => exception switch
        {
            AmazonS3Exception { StatusCode: HttpStatusCode.PreconditionFailed } precondition
                => new IOException("The blob changed while it was being read.", precondition),
            AmazonS3Exception { StatusCode: HttpStatusCode.NotFound } missing
                => new IOException("The blob is no longer available.", missing),
            _ => exception,
        };

    private void CloseCurrent()
    {
        if (_current is not null)
        {
            _current.Dispose();
            _current = null;
        }
    }
}