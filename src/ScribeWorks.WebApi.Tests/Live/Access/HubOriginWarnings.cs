using Microsoft.Extensions.Logging;
using ScribeWorks.WebApi.Features.Live.Access;

namespace ScribeWorks.WebApi.Tests.Live.Access;

// HubOriginGuard's logger, swapped in on the test host: it keeps the warnings it is given, formatted.
public sealed class HubOriginWarnings : ILogger<HubOriginGuard>
{
    private readonly List<string> _messages = [];

    public IReadOnlyList<string> Messages
    {
        get
        {
            lock (_messages)
            {
                return [.. _messages];
            }
        }
    }

    public IDisposable? BeginScope<TState>(TState state)
        where TState : notnull => null;

    public bool IsEnabled(LogLevel logLevel) => logLevel >= LogLevel.Warning;

    public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
    {
        if (IsEnabled(logLevel))
        {
            lock (_messages)
            {
                _messages.Add(formatter(state, exception));
            }
        }
    }
}
