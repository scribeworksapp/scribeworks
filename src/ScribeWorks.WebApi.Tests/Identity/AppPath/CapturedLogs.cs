using Microsoft.Extensions.Logging;

namespace ScribeWorks.WebApi.Tests.Identity.PhonePath;

// A logger provider added on the test host. It keeps each line with the scope values that were open when it was written.
public sealed class CapturedLogs : ILoggerProvider, ISupportExternalScope
{
    private readonly List<CapturedLine> _lines = [];
    private IExternalScopeProvider _scopes = new LoggerExternalScopeProvider();

    public IReadOnlyList<CapturedLine> Lines
    {
        get
        {
            lock (_lines)
            {
                return [.. _lines];
            }
        }
    }

    public ILogger CreateLogger(string categoryName) => new Writer(this, categoryName);

    public void SetScopeProvider(IExternalScopeProvider scopeProvider) => _scopes = scopeProvider;

    public void Dispose()
    {
    }

    private sealed class Writer(CapturedLogs owner, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => owner._scopes.Push(state);

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            var scopeValues = new Dictionary<string, string>();
            owner._scopes.ForEachScope(
                static (scope, values) =>
                {
                    if (scope is IEnumerable<KeyValuePair<string, object>> pairs)
                    {
                        foreach (var (key, value) in pairs)
                        {
                            values[key] = value?.ToString() ?? "";
                        }
                    }
                },
                scopeValues);
            lock (owner._lines)
            {
                owner._lines.Add(new CapturedLine(category, logLevel, formatter(state, exception), scopeValues));
            }
        }
    }
}

public sealed record CapturedLine(string Category, LogLevel Level, string Message, IReadOnlyDictionary<string, string> Scope);
