using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Files;

// One pass over the files of a model that are not on this instance yet: each comes from the bucket when it is there, otherwise from
// Hugging Face (and then goes up to the bucket). A file is written under a temporary name next to its final one, checked for size
// and sha256, and only then renamed, so the final name never holds a file that was not checked, whatever stops the run.
internal sealed class ModelDownloadRun(
    LocalSpeechModel model,
    IModelBucket? bucket,
    Func<HttpClient> openHuggingFace,
    Func<int, Task> onPercent,
    Action<Exception> onUploadFailed,
    TimeProvider clock)
{
    private const int BUFFER_BYTES = 1 << 20;
    public const string PART_SUFFIX = ".part";

    // Hugging Face sending nothing for this long ends the download: everything else that waits for this run would wait with it.
    private static readonly TimeSpan STALL_LIMIT = TimeSpan.FromMinutes(2);

    private HttpClient? _http;
    private long _finishedBytes;
    private int _lastPercent = -1;

    public async Task RunAsync(CancellationToken cancellationToken)
    {
        try
        {
            await FetchMissingAsync(cancellationToken);
        }
        finally
        {
            _http?.Dispose();
        }
    }

    private async Task FetchMissingAsync(CancellationToken cancellationToken)
    {
        var folder = SpeechModelFolder.Of(model);
        Directory.CreateDirectory(folder);
        await ReportAsync(0);
        foreach (var file in model.Files)
        {
            if (!SpeechModelFolder.HasFile(model, file))
            {
                await FetchAsync(folder, file, cancellationToken);
            }

            _finishedBytes += file.Bytes;
            await ReportAsync(_finishedBytes);
        }
    }

    private async Task FetchAsync(string folder, ModelFile file, CancellationToken cancellationToken)
    {
        var temp = Path.Combine(folder, $"{file.Name}.{Guid.NewGuid():N}{PART_SUFFIX}");
        try
        {
            var fromBucket = bucket is not null
                && await bucket.ExistsAsync(model.Id, file.Name, cancellationToken)
                && await TryFromBucketAsync(temp, file, cancellationToken);
            if (!fromBucket)
            {
                await FromHuggingFaceAsync(temp, file, cancellationToken);
                await ShareAsync(temp, file, cancellationToken);
            }

            File.Move(temp, Path.Combine(folder, file.Name), overwrite: true);
        }
        finally
        {
            File.Delete(temp);
        }
    }

    // The checked file goes up for the other instances. When that fails this instance still has a good copy, so the run goes on.
    private async Task ShareAsync(string temp, ModelFile file, CancellationToken cancellationToken)
    {
        if (bucket is null)
        {
            return;
        }

        try
        {
            await using var content = new FileStream(temp, FileMode.Open, FileAccess.Read, FileShare.Read, BUFFER_BYTES, FileOptions.Asynchronous | FileOptions.SequentialScan);
            await bucket.UploadAsync(model.Id, file.Name, content, cancellationToken);
        }
        catch (Exception e) when (!cancellationToken.IsCancellationRequested)
        {
            onUploadFailed(e);
        }
    }

    // False when the bucket's file is not the file the catalog names (cut short, or damaged): the run then goes to Hugging Face and
    // puts a good copy in its place.
    private async Task<bool> TryFromBucketAsync(string temp, ModelFile file, CancellationToken cancellationToken)
    {
        try
        {
            await WriteAndCheckAsync(temp, file, (destination, token) => bucket!.DownloadAsync(model.Id, file.Name, destination, token), null, cancellationToken);
            return true;
        }
        catch (SpeechModelUnavailableException)
        {
            File.Delete(temp);
            return false;
        }
        catch (FileNotFoundException)
        {
            File.Delete(temp);
            return false;
        }
    }

    private async Task FromHuggingFaceAsync(string temp, ModelFile file, CancellationToken cancellationToken)
    {
        _http ??= openHuggingFace();
        using var stall = new CancellationTokenSource(STALL_LIMIT, clock);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, stall.Token);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, file.Url);
            using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, linked.Token);
            response.EnsureSuccessStatusCode();
            await using var body = await response.Content.ReadAsStreamAsync(linked.Token);
            await WriteAndCheckAsync(temp, file, (destination, token) => body.CopyToAsync(destination, BUFFER_BYTES, token), () => stall.CancelAfter(STALL_LIMIT), linked.Token);
        }
        catch (OperationCanceledException) when (stall.IsCancellationRequested && !cancellationToken.IsCancellationRequested)
        {
            throw new SpeechModelUnavailableException($"Downloading {file.Name} of the speech model {model.Id} stopped: nothing came for {STALL_LIMIT.TotalMinutes:0} minutes.");
        }
        catch (Exception e) when (e is HttpRequestException or HttpIOException)
        {
            throw new SpeechModelUnavailableException($"Downloading {file.Name} of the speech model {model.Id} failed: {e.Message}");
        }
    }

    private async Task WriteAndCheckAsync(string temp, ModelFile file, Func<Stream, CancellationToken, Task> copy, Action? onWritten, CancellationToken cancellationToken)
    {
        string sha256;
        long written;
        await using (var disk = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, BUFFER_BYTES, FileOptions.Asynchronous))
        {
            await using var hashing = new HashingWriteStream(disk, total =>
            {
                onWritten?.Invoke();
                return ReportAsync(_finishedBytes + total);
            });
            await copy(hashing, cancellationToken);
            disk.Flush(flushToDisk: true);
            sha256 = hashing.Sha256Hex();
            written = hashing.BytesWritten;
        }

        if (written != file.Bytes || !string.Equals(sha256, file.Sha256, StringComparison.OrdinalIgnoreCase))
        {
            throw new SpeechModelUnavailableException($"The file {file.Name} of the speech model {model.Id} is not the pinned file: {written} bytes, sha256 {sha256}.");
        }
    }

    private async ValueTask ReportAsync(long bytes)
    {
        var percent = (int)Math.Min(100, bytes * 100 / Math.Max(1, model.SizeBytes));
        if (percent > _lastPercent)
        {
            _lastPercent = percent;
            await onPercent(percent);
        }
    }
}
