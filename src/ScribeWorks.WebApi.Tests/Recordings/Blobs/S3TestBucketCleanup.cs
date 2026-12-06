using NUnit.Framework;
using NUnit.Framework.Interfaces;
using ScribeWorks.WebApi.Features.Recordings.Blobs;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

// Registers each sw-test-* bucket at creation and deletes every registered bucket in DisposeAllAsync, even after failures.
internal sealed class S3TestBucketCleanup
{
    private readonly List<S3BlobConnection> _buckets = [];

    public static async Task WithAsync(Func<S3TestBucketCleanup, Task> run)
    {
        var buckets = new S3TestBucketCleanup();
        Exception? failure = null;
        try
        {
            await run(buckets);
        }
        catch (Exception exception)
        {
            failure = exception;
            throw;
        }
        finally
        {
            await buckets.DisposeAllAsync(failure);
        }
    }

    public async Task<S3BlobConnection> CreateAsync(string prefix = "")
    {
        var connection = await S3TestBuckets.NewBucketAsync(prefix);
        _buckets.Add(connection);
        return connection;
    }

    public void Register(S3BlobConnection connection) => _buckets.Add(connection);

    public async Task DisposeAllAsync(Exception? testFailure = null)
    {
        var failures = new List<Exception>();
        foreach (var connection in _buckets.ToArray())
        {
            try
            {
                await S3TestBuckets.DeleteBucketAsync(connection);
            }
            catch (Exception exception)
            {
                failures.Add(new InvalidOperationException($"Failed to delete test bucket '{connection.Bucket}'.", exception));
            }
        }

        _buckets.Clear();
        if (failures.Count == 0)
        {
            return;
        }

        var cleanup = new AggregateException("One or more test buckets could not be deleted.", failures);
        await TestContext.Error.WriteLineAsync(cleanup.ToString());
        if (testFailure is not null)
        {
            throw testFailure;
        }

        if (TestContext.CurrentContext.Result.Outcome.Status == TestStatus.Failed)
        {
            return;
        }

        throw cleanup;
    }
}