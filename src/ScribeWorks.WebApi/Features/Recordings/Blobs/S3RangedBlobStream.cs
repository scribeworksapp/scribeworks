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
    private readonly CancellationToken _cancellationToken;

    private long _position;
    private GetObjectResponse? _response;
    private Stream? _source;
    private bool _disposed;

    public S3RangedBlobStream(
        AmazonS3Client client,
        string bucket,
        string objectKey,
        string etag,
        long length,
        CancellationToken cancellationToken)
    {
        _client = client;
        _bucket = bucket;
        _objectKey = objectKey;
        _etag = etag;
        _length = length;
        _cancellationToken = cancellationToken;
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

        EnsureResponse();
        var read = _source!.Read(buffer, offset, count);
        _position += read;
        return read;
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
            CloseResponse();
            _position = next;
        }

        return _position;
    }

    public override void SetLength(long value) => throw new NotSupportedException();

    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

    public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        => ReadMemoryAsync(buffer, cancellationToken);

    protected override void Dispose(bool disposing)
    {
        if (disposing && !_disposed)
        {
            _disposed = true;
            CloseResponse();
        }

        base.Dispose(disposing);
    }

    private async ValueTask<int> ReadMemoryAsync(Memory<byte> buffer, CancellationToken cancellationToken)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (buffer.Length == 0)
        {
            return 0;
        }

        await EnsureResponseAsync().ConfigureAwait(false);
        var read = await _source!.ReadAsync(buffer, cancellationToken).ConfigureAwait(false);
        _position += read;
        return read;
    }

    private void EnsureResponse()
    {
        if (_source is not null)
        {
            return;
        }

        if (_position >= _length)
        {
            _source = Stream.Null;
            return;
        }

        GetObjectResponse? opened = null;
        Exception? failure = null;
        using (var done = new ManualResetEventSlim(initialState: false))
        {
            _ = Task.Run(async () =>
            {
                try
                {
                    opened = await _client.GetObjectAsync(RangedRequest(), _cancellationToken).ConfigureAwait(false);
                }
                catch (Exception caught)
                {
                    failure = caught;
                }
                finally
                {
                    done.Set();
                }
            }, _cancellationToken);
            done.Wait(_cancellationToken);
        }

        if (failure is AmazonS3Exception { StatusCode: HttpStatusCode.PreconditionFailed } precondition)
        {
            throw new IOException("The blob changed while it was being read.", precondition);
        }

        if (failure is AmazonS3Exception { StatusCode: HttpStatusCode.NotFound })
        {
            throw new IOException("The blob is no longer available.", failure);
        }

        if (failure is not null)
        {
            throw failure;
        }

        _response = opened;
        _source = opened!.ResponseStream;
    }

    private async Task EnsureResponseAsync()
    {
        if (_source is not null)
        {
            return;
        }

        if (_position >= _length)
        {
            _source = Stream.Null;
            return;
        }

        try
        {
            _response = await _client.GetObjectAsync(RangedRequest(), _cancellationToken).ConfigureAwait(false);
            _source = _response.ResponseStream;
        }
        catch (AmazonS3Exception e) when (e.StatusCode == HttpStatusCode.PreconditionFailed)
        {
            throw new IOException("The blob changed while it was being read.", e);
        }
        catch (AmazonS3Exception e) when (e.StatusCode == HttpStatusCode.NotFound)
        {
            throw new IOException("The blob is no longer available.", e);
        }
    }

    private GetObjectRequest RangedRequest() => new()
    {
        BucketName = _bucket,
        Key = _objectKey,
        EtagToMatch = _etag,
        ByteRange = new ByteRange($"bytes={_position}-"),
    };

    private void CloseResponse()
    {
        if (_response is not null)
        {
            _response.Dispose();
            _response = null;
        }

        _source = null;
    }
}