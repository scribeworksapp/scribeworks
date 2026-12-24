using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// Runs something once, just before the next write to an existing speech model row: another admin's change that lands between what
// a request read and what it writes.
public sealed class BeforeOfferUpdate : DbCommandInterceptor
{
    private Func<Task>? _next;

    public void Run(Func<Task> action) => _next = action;

    public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        await FireAsync(command);
        return await base.NonQueryExecutingAsync(command, eventData, result, cancellationToken);
    }

    // A tracked row is saved with a command that reads back, so it comes through here.
    public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
    {
        await FireAsync(command);
        return await base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
    }

    private async Task FireAsync(DbCommand command)
    {
        if (_next is { } action && command.CommandText.Contains("UPDATE \"SpeechModelOffers\"", StringComparison.Ordinal))
        {
            _next = null;
            await action();
        }
    }
}
