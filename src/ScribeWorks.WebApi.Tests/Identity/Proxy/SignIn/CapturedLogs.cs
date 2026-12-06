using Serilog.Core;
using Serilog.Events;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.SignIn;

// A Serilog sink that keeps every rendered log line, with its exception, so a test can search what the app wrote.
public sealed class CapturedLogs : ILogEventSink
{
    private readonly List<string> _lines = [];

    public IReadOnlyList<string> Lines
    {
        get
        {
            lock (_lines)
            {
                return [.. _lines];
            }
        }
    }

    public void Emit(LogEvent logEvent)
    {
        lock (_lines)
        {
            _lines.Add(logEvent.RenderMessage() + logEvent.Exception);
        }
    }
}
