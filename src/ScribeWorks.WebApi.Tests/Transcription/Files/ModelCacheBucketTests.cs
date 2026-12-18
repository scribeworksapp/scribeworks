using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Recordings.Blobs;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Tests.Recordings.Blobs;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Transcription.Files;

// Two instances sharing one bucket, on a real S3-compatible store. An "instance" is a cache of its own with its own models folder;
// the folder is read from the environment at call time, so a test points it at the instance's folder around each call.
[RequiresTestS3]
[TestFixture]
public sealed class ModelCacheBucketTests : ModelFilesFixture
{
    private S3TestBucketCleanup _buckets = null!;
    private S3BlobConnection _connection = null!;
    private S3BlobStore _blobs = null!;
    private ModelBucketSource _source = null!;
    private ModelCache _instanceA = null!;
    private ModelCache _instanceB = null!;
    private NoInternetFactory _offline = null!;
    private string _folderA = null!;
    private string _folderB = null!;

    [SetUp]
    public async Task CreateBucketAndTwoInstances()
    {
        _buckets = new S3TestBucketCleanup();
        _connection = await _buckets.CreateAsync();
        var test = Guid.NewGuid().ToString("N");
        _folderA = Path.Combine(ModelsFolder, $"instance-a-{test}");
        _folderB = Path.Combine(ModelsFolder, $"instance-b-{test}");
        using (OnInstance(_folderA))
        {
            _blobs = new S3BlobStore(_connection);
            _source = new ModelBucketSource(_blobs);
        }

        _offline = new NoInternetFactory();
        var huggingFace = Factory.Services.GetRequiredService<IHttpClientFactory>();
        _instanceA = ActivatorUtilities.CreateInstance<ModelCache>(Factory.Services, huggingFace, _source);
        _instanceB = ActivatorUtilities.CreateInstance<ModelCache>(Factory.Services, (IHttpClientFactory)_offline, _source);
    }

    [TearDown]
    public async Task DeleteBucket()
    {
        _source.Dispose();
        _blobs.Dispose();
        await _buckets.DisposeAllAsync();
    }

    [Test]
    public async Task EnsureLocal_OnASecondInstance_ShouldPullFromTheBucketWithoutAskingHuggingFace()
    {
        var fake = FakeSpeechModel.Make(300_000, 1000);
        HuggingFace.Serve(fake);
        using (OnInstance(_folderA))
        {
            (await _instanceA.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
            await _instanceA.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
            (await _instanceA.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.OnInstance);
        }

        var requestsAfterA = fake.Model.Files.Sum(f => HuggingFace.Requests(f.Url));
        using (OnInstance(_folderB))
        {
            (await _instanceB.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.InBucket);
            var folder = await _instanceB.EnsureLocalAsync(fake.Model, null, CancellationToken.None);

            (await _instanceB.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.OnInstance);
            foreach (var file in fake.Model.Files)
            {
                (await File.ReadAllBytesAsync(Path.Combine(folder, file.Name))).ShouldBe(fake.ContentByUrl[file.Url]);
            }

            folder.ShouldBe(Path.Combine(_folderB, fake.Model.Id));
        }

        requestsAfterA.ShouldBe(2);
        fake.Model.Files.Sum(f => HuggingFace.Requests(f.Url)).ShouldBe(requestsAfterA);
        _offline.Asked.ShouldBe(0);
    }

    [Test]
    public void TheBucket_ShouldNotTouchTheModelsFolderUntilAModelIsAskedFor()
    {
        // The source is made when the server starts, also on a server whose models folder can't be written and that runs no model.
        Directory.Exists(_folderA).ShouldBeFalse();
    }

    [Test]
    public async Task Remove_ShouldClearTheInstanceAndTheBucket()
    {
        var fake = FakeSpeechModel.Make(2000, 3000);
        HuggingFace.Serve(fake);
        using (OnInstance(_folderA))
        {
            await _instanceA.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
            await _instanceA.RemoveAsync(fake.Model, CancellationToken.None);

            Directory.Exists(Path.Combine(_folderA, fake.Model.Id)).ShouldBeFalse();
            (await _instanceA.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
        }

        foreach (var file in fake.Model.Files)
        {
            (await _source.Bucket!.ExistsAsync(fake.Model.Id, file.Name, CancellationToken.None)).ShouldBeFalse();
        }

        using (OnInstance(_folderB))
        {
            (await _instanceB.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
        }
    }

    [Test]
    public async Task EnsureLocal_WhenTheBucketHoldsADamagedFile_ShouldFetchAGoodOneAndRepairTheBucket()
    {
        var fake = FakeSpeechModel.Make(5000);
        HuggingFace.Serve(fake);
        var damaged = (byte[])fake.ContentByUrl[fake.UrlOf(0)].Clone();
        damaged[7] ^= 0xFF;
        await using (var content = new MemoryStream(damaged))
        {
            await _source.Bucket!.UploadAsync(fake.Model.Id, "file0.bin", content, CancellationToken.None);
        }

        using (OnInstance(_folderA))
        {
            await _instanceA.EnsureLocalAsync(fake.Model, null, CancellationToken.None);
            (await File.ReadAllBytesAsync(Path.Combine(_folderA, fake.Model.Id, "file0.bin"))).ShouldBe(fake.ContentByUrl[fake.UrlOf(0)]);
        }

        HuggingFace.Requests(fake.UrlOf(0)).ShouldBe(1);
        await using var repaired = new MemoryStream();
        await _source.Bucket.DownloadAsync(fake.Model.Id, "file0.bin", repaired, CancellationToken.None);
        repaired.ToArray().ShouldBe(fake.ContentByUrl[fake.UrlOf(0)]);
    }

    [Test]
    public async Task EnsureLocal_WhenHuggingFaceSendsAWrongFile_ShouldNotPutItInTheBucket()
    {
        var fake = FakeSpeechModel.Make(5000);
        HuggingFace.ServeInstead(fake.UrlOf(0), new byte[5000]);

        using (OnInstance(_folderA))
        {
            await Should.ThrowAsync<SpeechModelUnavailableException>(async () => await _instanceA.EnsureLocalAsync(fake.Model, null, CancellationToken.None));
            (await _instanceA.PlaceAsync(fake.Model, CancellationToken.None)).ShouldBe(ModelPlace.NotDownloaded);
        }

        (await _source.Bucket!.ExistsAsync(fake.Model.Id, "file0.bin", CancellationToken.None)).ShouldBeFalse();
    }

    private static FolderScope OnInstance(string folder) => new(folder);

    private sealed class FolderScope : IDisposable
    {
        private readonly string? _before = Environment.GetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING);

        public FolderScope(string folder) => Environment.SetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING, folder);

        public void Dispose() => Environment.SetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING, _before);
    }

    // A second instance that must not reach Hugging Face: any client it asks for is counted, and none is given.
    private sealed class NoInternetFactory : IHttpClientFactory
    {
        public int Asked { get; private set; }

        public HttpClient CreateClient(string name)
        {
            Asked++;
            throw new InvalidOperationException("This instance must take the files from the bucket, not from Hugging Face.");
        }
    }
}
