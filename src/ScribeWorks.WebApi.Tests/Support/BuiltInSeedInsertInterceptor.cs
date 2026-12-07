using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace ScribeWorks.WebApi.Tests.Support;

public sealed class BuiltInSeedRaceStateHolder
{
    public BuiltInSeedRaceState State { get; private set; } = new();

    public void ResetForNextAttempt() => State = new BuiltInSeedRaceState();
}

public sealed class BuiltInSeedInsertInterceptor(BuiltInSeedRaceStateHolder holder, int hostId) : DbCommandInterceptor
{
    public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command,
        CommandEventData eventData,
        InterceptionResult<DbDataReader> result,
        CancellationToken cancellationToken = default)
    {
        if (IsBuiltInSeedInsert(command))
        {
            await OnBuiltInSeedInsertBeforeExecuteAsync(cancellationToken);
        }

        return await base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
    }

    public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
        DbCommand command,
        CommandEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        if (IsBuiltInSeedInsert(command))
        {
            await OnBuiltInSeedInsertBeforeExecuteAsync(cancellationToken);
        }

        return await base.NonQueryExecutingAsync(command, eventData, result, cancellationToken);
    }

    private async Task OnBuiltInSeedInsertBeforeExecuteAsync(CancellationToken cancellationToken)
        => await holder.State.OnBuiltInSeedInsertBeforeExecuteAsync(hostId, cancellationToken);

    private static bool IsBuiltInSeedInsert(DbCommand command)
    {
        var text = command.CommandText;
        if (!text.Contains("INSERT", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        return text.Contains("SummaryTemplates", StringComparison.OrdinalIgnoreCase)
            || text.Contains("SummaryTemplateSections", StringComparison.OrdinalIgnoreCase);
    }
}

public sealed class BuiltInSeedRaceState
{
    private int _firstHostBlockedOnInsert;

    private int _firstHostHoldGateConsumed;

    private readonly TaskCompletionSource _firstHostHeldAtSeedInsert = new(TaskCreationOptions.RunContinuationsAsynchronously);

    private readonly SemaphoreSlim _releaseFirstHost = new(0, 1);

    private readonly TaskCompletionSource _overlapDetected = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public bool OverlapDetected { get; private set; }

    public Task FirstHostHeldAtSeedInsert => _firstHostHeldAtSeedInsert.Task;

    public Task OverlapDetectedTask => _overlapDetected.Task;

    public async Task OnBuiltInSeedInsertBeforeExecuteAsync(int hostId, CancellationToken cancellationToken)
    {
        if (hostId != 1)
        {
            if (Volatile.Read(ref _firstHostBlockedOnInsert) == 1)
            {
                MarkOverlapAndReleaseFirstHost();
            }

            return;
        }

        if (Volatile.Read(ref _firstHostHoldGateConsumed) != 0)
        {
            return;
        }

        if (Interlocked.CompareExchange(ref _firstHostBlockedOnInsert, 1, 0) == 0)
        {
            Interlocked.Exchange(ref _firstHostHoldGateConsumed, 1);
            _firstHostHeldAtSeedInsert.TrySetResult();
            try
            {
                await _releaseFirstHost.WaitAsync(cancellationToken);
            }
            finally
            {
                Interlocked.Exchange(ref _firstHostBlockedOnInsert, 0);
            }

            return;
        }

        if (Volatile.Read(ref _firstHostBlockedOnInsert) == 1)
        {
            MarkOverlapAndReleaseFirstHost();
        }
    }

    public void MarkOverlapAndReleaseFirstHost()
    {
        OverlapDetected = true;
        _overlapDetected.TrySetResult();
        ReleaseFirstHost();
    }

    public void ReleaseFirstHost()
    {
        if (_releaseFirstHost.CurrentCount == 0)
        {
            _releaseFirstHost.Release();
        }
    }
}