using System.Diagnostics;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Files;

// The background downloads, on a cache that reports 50 percent and then waits, so a test sees a download while it runs.
[TestFixture]
public sealed class ModelDownloadsTests
{
    private static readonly LocalSpeechModel Model = SpeechModelCatalog.All[0];

    [Test]
    public async Task Start_ShouldRunTheDownloadInTheBackgroundAndReportItsPercent()
    {
        var cache = new HoldingModelCache();
        var live = new RecordingLiveEvents();
        var downloads = Downloads(cache, live);
        downloads.Progress(Model.Id).ShouldBeNull();

        downloads.Start(Model.Id);
        downloads.Start(Model.Id);

        downloads.Progress(Model.Id).ShouldNotBeNull();
        await Within.SecondsAsync(cache.Reported50);
        await WaitUntilAsync(() => downloads.Progress(Model.Id) == 50);
        cache.Asked.ShouldBe(1);
        live.ToAdmins.ShouldBeEmpty();
        cache.Release();

        // Admins are told after the percent is gone, so a page that reads again on the event sees the download has ended.
        await WaitUntilAsync(() => live.ToAdmins.Count > 0);
        downloads.Progress(Model.Id).ShouldBeNull();
    }

    [Test]
    public async Task Start_WhenTheDownloadFails_ShouldEndTheProgressAndLetTheAdminStartAgain()
    {
        var cache = new HoldingModelCache { Failure = new HttpRequestException("offline") };
        var downloads = Downloads(cache);

        downloads.Start(Model.Id);
        await WaitUntilAsync(() => downloads.Progress(Model.Id) is null);
        cache.Failure = null;
        downloads.Start(Model.Id);
        await Within.SecondsAsync(cache.Reported50);
        await WaitUntilAsync(() => downloads.Progress(Model.Id) == 50);

        cache.Asked.ShouldBe(2);
        cache.Release();
    }

    [Test]
    public void Start_WhenTheModelIsNotInTheCatalog_ShouldRefuse()
    {
        Should.Throw<ArgumentException>(() => Downloads(new HoldingModelCache()).Start("no-such-model"));
    }

    private static ModelDownloads Downloads(IModelCache cache, RecordingLiveEvents? live = null) => new(cache, live ?? new RecordingLiveEvents(), new StoppedNever(), NullLogger<ModelDownloads>.Instance);

    private static async Task WaitUntilAsync(Func<bool> condition)
    {
        var clock = Stopwatch.StartNew();
        while (!condition())
        {
            (clock.Elapsed < TimeSpan.FromSeconds(5)).ShouldBeTrue("it did not happen in time");
            await Task.Yield();
        }
    }

    private sealed class StoppedNever : IHostApplicationLifetime
    {
        public CancellationToken ApplicationStarted => CancellationToken.None;

        public CancellationToken ApplicationStopping => CancellationToken.None;

        public CancellationToken ApplicationStopped => CancellationToken.None;

        public void StopApplication()
        {
        }
    }

    private sealed class HoldingModelCache : IModelCache
    {
        private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _reported50 = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _asked;

        public Exception? Failure { get; set; }

        public int Asked => _asked;

        public Task Reported50 => _reported50.Task;

        public void Release() => _release.TrySetResult();

        public Task<ModelPlace> PlaceAsync(LocalSpeechModel model, CancellationToken cancellationToken) => Task.FromResult(ModelPlace.NotDownloaded);

        public async Task<string> EnsureLocalAsync(LocalSpeechModel model, IProgress<int>? progress, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref _asked);
            if (Failure is { } failure)
            {
                throw failure;
            }

            progress?.Report(50);
            _reported50.TrySetResult();
            await Task.WhenAny(_release.Task, Task.Delay(Timeout.Infinite, cancellationToken));
            cancellationToken.ThrowIfCancellationRequested();
            return "folder";
        }

        public Task RemoveAsync(LocalSpeechModel model, CancellationToken cancellationToken) => Task.CompletedTask;
    }
}
