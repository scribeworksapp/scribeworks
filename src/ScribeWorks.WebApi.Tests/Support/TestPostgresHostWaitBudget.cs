namespace ScribeWorks.WebApi.Tests.Support;

public sealed class TestPostgresHostWaitBudget
{
    private readonly long _deadlineTickCount;

    private readonly TimeSpan _totalBudget;

    public TestPostgresHostWaitBudget(TimeSpan totalBudget)
    {
        _totalBudget = totalBudget;
        _deadlineTickCount = Environment.TickCount64 + (long)totalBudget.TotalMilliseconds;
    }

    public static TestPostgresHostWaitBudget Start(
        TimeSpan? totalBudget = null)
        => new(totalBudget ?? TestPostgresHostWait.DefaultJoinTimeout);

    public TimeSpan TotalBudget => _totalBudget;

    public void ThrowIfExpired(string operation)
    {
        if (Environment.TickCount64 > _deadlineTickCount)
        {
            throw new InvalidOperationException(
                $"{operation} exceeded the test time budget of {_totalBudget}.");
        }
    }
}