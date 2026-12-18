using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Files;

[TestFixture]
public sealed class ModelCacheDownloadTests : ModelFilesFixture
{
    [Test]
    public async Task EnsureLocal_WhenTheModelIsNotThere_ShouldDownloadCheckAndPlaceItOnTheInstance()
    {
        var fake = FakeSpeechModel.Make(3_000_000, 1_500_000, 20);
        HuggingFace.Serve(fake);
        var steps = new List<int>();

        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
        var folder = await Cache.EnsureLocalAsync(fake.Model, new SyncProgress(steps), CancellationToken.None);

        folder.ShouldBe(Path.Combine(ModelsFolder, fake.Model.Id));
        foreach (var file in fake.Model.Files)
        {
            (await File.ReadAllBytesAsync(Path.Combine(folder, file.Name))).ShouldBe(fake.ContentByUrl[file.Url]);
        }

        Directory.GetFiles(folder).Select(Path.GetFileName).Order().ShouldBe(fake.Model.Files.Select(f => f.Name).Order());
        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.OnInstance);
        steps.ShouldBe([.. steps.Order()]);
        steps[^1].ShouldBe(100);
        fake.Model.Files.ShouldAllBe(f => HuggingFace.Requests(f.Url) == 1);
    }

    [Test]
    public async Task EnsureLocal_WhenTheModelIsOnTheInstance_ShouldNotAskHuggingFace()
    {
        var fake = FakeSpeechModel.Make(100, 200);
        HuggingFace.Serve(fake);
        await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);

        await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);

        fake.Model.Files.ShouldAllBe(f => HuggingFace.Requests(f.Url) == 1);
    }

    [Test]
    public async Task EnsureLocal_WhileDownloading_ShouldTellAdminsAtEveryFivePercentAndPlaceDownloading()
    {
        var fake = FakeSpeechModel.Make(4_000_000);
        HuggingFace.Serve(fake);
        HuggingFace.Hold();

        var running = Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
        await Within.SecondsAsync(HuggingFace.FirstRequest);
        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.Downloading);
        HuggingFace.Release();
        await Within.SecondsAsync(running);

        var events = Live.ToAdmins;
        events.ShouldAllBe(e => e is TranscriptionChanged);
        // A start, one per five percent, and the end: about twenty, never one per percent.
        events.Count.ShouldBeInRange(20, 25);
    }

    [Test]
    public async Task EnsureLocal_WhenTheSha256IsWrong_ShouldLeaveNothingBehind()
    {
        var fake = FakeSpeechModel.Make(5000);
        var damaged = (byte[])fake.ContentByUrl[fake.UrlOf(0)].Clone();
        damaged[10] ^= 0xFF;
        HuggingFace.ServeInstead(fake.UrlOf(0), damaged);

        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None));

        Directory.GetFileSystemEntries(Path.Combine(ModelsFolder, fake.Model.Id)).ShouldBeEmpty();
        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
    }

    [Test]
    public async Task EnsureLocal_WhenALaterFileIsWrong_ShouldKeepTheCheckedFileAndNeverShowTheWrongOne()
    {
        var fake = FakeSpeechModel.Make(5000, 5000);
        HuggingFace.Serve(fake);
        HuggingFace.ServeInstead(fake.UrlOf(1), new byte[5000]);

        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None));

        Directory.GetFiles(Path.Combine(ModelsFolder, fake.Model.Id)).Select(Path.GetFileName).ShouldBe(["file0.bin"]);
        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
    }

    [Test]
    public async Task EnsureLocal_WhenTheConnectionDropsHalfway_ShouldNeverShowTheShortFile()
    {
        var fake = FakeSpeechModel.Make(100_000);
        HuggingFace.Serve(fake);
        HuggingFace.StopShort(fake.UrlOf(0), 60_000);

        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None));

        Directory.GetFileSystemEntries(Path.Combine(ModelsFolder, fake.Model.Id)).ShouldBeEmpty();
    }

    [Test]
    public async Task EnsureLocal_WhenCancelledHalfway_ShouldNeverShowTheFileAndTheNextCallFinishesIt()
    {
        var fake = FakeSpeechModel.Make(100_000);
        HuggingFace.Serve(fake);
        HuggingFace.StallAfter(fake.UrlOf(0), 40_000);
        using var cancel = new CancellationTokenSource();

        var running = Cache.EnsureLocalAsync(fake.Model, null, cancel.Token);
        await Within.SecondsAsync(HuggingFace.Stalled);
        File.Exists(Path.Combine(ModelsFolder, fake.Model.Id, "file0.bin")).ShouldBeFalse();
        await cancel.CancelAsync();
        await Should.ThrowAsync<OperationCanceledException>(async () => await running);

        Directory.GetFileSystemEntries(Path.Combine(ModelsFolder, fake.Model.Id)).ShouldBeEmpty();
        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);

        HuggingFace.StallAfter(fake.UrlOf(0), int.MaxValue);
        await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
        (await File.ReadAllBytesAsync(Path.Combine(ModelsFolder, fake.Model.Id, "file0.bin"))).ShouldBe(fake.ContentByUrl[fake.UrlOf(0)]);
    }

    [Test]
    public async Task EnsureLocal_AfterACrash_ShouldRemoveTheLeftoverAndReplaceAShortFile()
    {
        var fake = FakeSpeechModel.Make(8000);
        HuggingFace.Serve(fake);
        var folder = Path.Combine(ModelsFolder, fake.Model.Id);
        Directory.CreateDirectory(folder);
        var leftover = Path.Combine(folder, "file0.bin.deadbeef.part");
        await File.WriteAllBytesAsync(leftover, new byte[100]);
        await File.WriteAllBytesAsync(Path.Combine(folder, "file0.bin"), new byte[100]);

        (await Cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
        await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);

        File.Exists(leftover).ShouldBeFalse();
        (await File.ReadAllBytesAsync(Path.Combine(folder, "file0.bin"))).ShouldBe(fake.ContentByUrl[fake.UrlOf(0)]);
    }

    [Test]
    public async Task EnsureLocal_WhenTwoCallersAskAtOnce_ShouldDownloadOnce()
    {
        var fake = FakeSpeechModel.Make(200_000, 100_000);
        HuggingFace.Serve(fake);
        HuggingFace.Hold();

        var first = Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
        await Within.SecondsAsync(HuggingFace.FirstRequest);
        var second = Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
        HuggingFace.Release();
        var folders = await Within.SecondsAsync(Task.WhenAll(first, second));

        folders[0].ShouldBe(folders[1]);
        fake.Model.Files.ShouldAllBe(f => HuggingFace.Requests(f.Url) == 1);
    }

    [Test]
    public async Task EnsureLocal_WhileAnotherProcessHoldsTheLockFile_ShouldWaitAndThenFindTheModelThere()
    {
        var fake = FakeSpeechModel.Make(3000);
        HuggingFace.Serve(fake);
        Directory.CreateDirectory(ModelsFolder);
        var other = new FileStream(Path.Combine(ModelsFolder, fake.Model.Id + ".lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        var waiting = Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
        waiting.IsCompleted.ShouldBeFalse();
        fake.Model.Files.Sum(f => HuggingFace.Requests(f.Url)).ShouldBe(0);

        // The other process finishes the model, then lets go. The lock is polled on the clock, which is fake here and moves on.
        var folder = Path.Combine(ModelsFolder, fake.Model.Id);
        Directory.CreateDirectory(folder);
        await File.WriteAllBytesAsync(Path.Combine(folder, "file0.bin"), fake.ContentByUrl[fake.UrlOf(0)]);
        await other.DisposeAsync();
        Clock.Advance(TimeSpan.FromSeconds(2));
        await Within.SecondsAsync(waiting);

        fake.Model.Files.Sum(f => HuggingFace.Requests(f.Url)).ShouldBe(0);
    }

    [Test]
    public async Task EnsureLocal_WhenHuggingFaceGoesSilent_ShouldGiveUpAndLeaveNothingBehind()
    {
        var fake = FakeSpeechModel.Make(100_000);
        HuggingFace.Serve(fake);
        HuggingFace.StallAfter(fake.UrlOf(0), 40_000);

        var running = Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
        await Within.SecondsAsync(HuggingFace.Stalled);
        Clock.Advance(TimeSpan.FromMinutes(3));

        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Within.SecondsAsync(running));
        Directory.GetFileSystemEntries(Path.Combine(ModelsFolder, fake.Model.Id)).ShouldBeEmpty();
    }

    [Test]
    public async Task EnsureLocal_WhenHuggingFaceRefuses_ShouldSayTheModelIsUnavailable()
    {
        var fake = FakeSpeechModel.Make(1000);

        await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await Cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None));
    }

    [Test]
    public async Task EnsureLocal_WhenTheLockFileCantBeMade_ShouldFailInsteadOfWaiting()
    {
        // A name longer than a file system takes: an IOException, as a full disk is, that no waiting will end.
        var fake = FakeSpeechModel.Make(1000);
        var model = fake.Model with { Id = new string('x', 300) };

        await Should.ThrowAsync<IOException>(async () => await Within.SecondsAsync(Cache.EnsureLocalAsync(model, null, CancellationToken.None)));
    }

    [Test]
    public async Task EnsureLocal_WhenTheBucketTakesNoUpload_ShouldStillKeepTheDownload()
    {
        var fake = FakeSpeechModel.Make(5000, 3000);
        HuggingFace.Serve(fake);
        var cache = ActivatorUtilities.CreateInstance<ModelCache>(Factory.Services, new FullBucket());

        await cache.EnsureLocalAsync(fake.Model, null, CancellationToken.None);

        (await cache.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.OnInstance);
        fake.Model.Files.ShouldAllBe(f => HuggingFace.Requests(f.Url) == 1);
    }

    // Holds nothing and takes nothing.
    private sealed class FullBucket : IModelBucketSource, IModelBucket
    {
        public IModelBucket Bucket => this;

        public Task<bool> ExistsAsync(string modelId, string file, CancellationToken cancellationToken) => Task.FromResult(false);

        public Task DownloadAsync(string modelId, string file, Stream destination, CancellationToken cancellationToken) => throw new FileNotFoundException();

        public Task UploadAsync(string modelId, string file, Stream content, CancellationToken cancellationToken) => throw new InvalidOperationException("The bucket is full.");

        public Task DeleteAsync(string modelId, string file, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    private sealed class SyncProgress(List<int> steps) : IProgress<int>
    {
        public void Report(int value) => steps.Add(value);
    }
}
