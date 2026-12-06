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
    private readonly SemaphoreSlim _openLock = new(1, 1);

    private long _position;
    private int _openGeneration;
    private Task<GetObjectResponse>? _inflightOpen;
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
        _ = cancellationToken;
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

        WaitForSource(CancellationToken.None);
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
            AbortOpen();
            ResetResponse();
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
            AbortOpen();
            ResetResponse();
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

        await PopulateSourceAsync(cancellationToken).ConfigureAwait(false);
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (_source is null)
        {
            throw new IOException("The blob stream is not open.");
        }

        try
        {
            var read = await _source.ReadAsync(buffer, cancellationToken).ConfigureAwait(false);
            _position += read;
            return read;
        }
        catch (OperationCanceledException)
        {
            ResetResponse();
            throw;
        }
        catch (Exception)
        {
            ResetResponse();
            throw;
        }
    }

    private void WaitForSource(CancellationToken cancellationToken)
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

        cancellationToken.ThrowIfCancellationRequested();
        PopulateSourceAsync(cancellationToken).GetAwaiter().GetResult();
    }

    private async Task PopulateSourceAsync(CancellationToken cancellationToken)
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

        Task<GetObjectResponse> open;
        var generation = _openGeneration;
        await _openLock.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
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

            generation = _openGeneration;
            if (_inflightOpen is null)
            {
                _inflightOpen = _client.GetObjectAsync(RangedRequest(), cancellationToken);
            }

            open = _inflightOpen;
        }
        finally
        {
            _openLock.Release();
        }

        try
        {
            var response = await open.ConfigureAwait(false);
            await _openLock.WaitAsync(cancellationToken).ConfigureAwait(false);
            try
            {
                if (_disposed || generation != _openGeneration)
                {
                    response.Dispose();
                    return;
                }

                if (_source is not null)
                {
                    response.Dispose();
                    return;
                }

                _response = response;
                _source = response.ResponseStream;
            }
            finally
            {
                _openLock.Release();
            }
        }
        catch (OperationCanceledException)
        {
            ResetResponse();
            throw;
        }
        catch (Exception exception)
        {
            ResetResponse();
            throw MapGetException(exception);
        }
        finally
        {
            await _openLock.WaitAsync(CancellationToken.None).ConfigureAwait(false);
            try
            {
                if (ReferenceEquals(_inflightOpen, open))
                {
                    _inflightOpen = null;
                }
            }
            finally
            {
                _openLock.Release();
            }
        }
    }

    private void AbortOpen() => Interlocked.Increment(ref _openGeneration);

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

    private void ResetResponse()
    {
        if (_response is not null)
        {
            _response.Dispose();
            _response = null;
        }

        _source = null;
    }
}