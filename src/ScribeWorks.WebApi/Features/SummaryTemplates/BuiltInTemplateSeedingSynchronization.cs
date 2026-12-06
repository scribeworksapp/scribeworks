namespace ScribeWorks.WebApi.Features.SummaryTemplates;

public sealed class BuiltInTemplateSeedingSynchronization
{
    private int _concurrentSeedDepth;

    public int MaxConcurrentSeedDepth { get; private set; }

    public Func<CancellationToken, Task>? OnEnterSeedAsync { get; set; }

    public void Reset()
    {
        _concurrentSeedDepth = 0;
        MaxConcurrentSeedDepth = 0;
        OnEnterSeedAsync = null;
    }

    public async Task EnterSeedAsync(CancellationToken cancellationToken)
    {
        var depth = Interlocked.Increment(ref _concurrentSeedDepth);
        if (depth > MaxConcurrentSeedDepth)
        {
            MaxConcurrentSeedDepth = depth;
        }

        if (OnEnterSeedAsync != null)
        {
            await OnEnterSeedAsync(cancellationToken);
        }
    }

    public void ExitSeed() => Interlocked.Decrement(ref _concurrentSeedDepth);
}