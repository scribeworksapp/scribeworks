using Microsoft.Extensions.Configuration;
using ScribeWorks.WebApi.Features.Recordings;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

[TestFixture]
public sealed class FileBlobStoreContractTests : BlobStoreContract
{
    private string _root = null!;

    [SetUp]
    public void CreateRoot()
    {
        _root = Path.Combine(Path.GetTempPath(), $"scribe-blob-contract-{Guid.NewGuid():N}");
        Directory.CreateDirectory(_root);
    }

    [TearDown]
    public void DeleteRoot()
    {
        if (Directory.Exists(_root))
        {
            Directory.Delete(_root, recursive: true);
        }
    }

    protected override Task<IBlobStore> CreateStoreAsync()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            [FileBlobStore.BLOB_PATH_SETTING] = _root,
        }).Build();
        return Task.FromResult<IBlobStore>(new FileBlobStore(config));
    }
}