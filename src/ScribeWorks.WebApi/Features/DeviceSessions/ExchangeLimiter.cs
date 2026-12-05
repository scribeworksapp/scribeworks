using System.Collections.Concurrent;
using System.Net;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.DeviceSessions;

// POST /api/auth/device-sessions/exchange is anonymous, and every attempt takes SQLite's write lock (a known code is marked
// used whatever the outcome), so a flood from one caller would stall every other write. A phone exchanges once per sign-in,
// so the budget only bites on a flood. Each caller (by remote address) gets PER_MINUTE attempts in a fixed one-minute
// window on the app's clock. Per process. Windows that have ended are dropped as new attempts come in.
[RegisterSingleton(Concrete = true)]
public sealed class ExchangeLimiter(TimeProvider clock)
{
    public const int PER_MINUTE = 10;

    private static readonly TimeSpan WINDOW = TimeSpan.FromMinutes(1);

    private readonly ConcurrentDictionary<string, Window> _windows = new(StringComparer.Ordinal);

    // True when the caller may exchange now, and counts the attempt.
    public bool TryAcquire(IPAddress? caller)
    {
        var now = clock.GetUtcNow();
        foreach (var ended in _windows.Where(w => now - w.Value.Start >= WINDOW))
        {
            _windows.TryRemove(ended);
        }
        var window = _windows.AddOrUpdate(
            caller?.ToString() ?? "unknown",
            _ => new Window(now, 1),
            (_, current) => current with { Count = current.Count + 1 });
        return window.Count <= PER_MINUTE;
    }

    private sealed record Window(DateTimeOffset Start, int Count);
}
