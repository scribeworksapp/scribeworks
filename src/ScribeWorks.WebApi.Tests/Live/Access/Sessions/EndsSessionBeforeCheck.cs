using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// The IHubSessionCheck seam, swapped in through ConfigureTestServices: once armed with a device session, the next check of a
// caller holding that session first ends it, and then runs the real check. That is a session that ends between
// DeviceConnections registering a connection and re-reading it. The end is written straight to the table, not through
// IDeviceSessions.EndAsync, so it does not abort the connection itself: only the re-read can catch it, as when the end
// committed before the registration.
public sealed class EndsSessionBeforeCheck : IHubSessionCheck
{
    private IHubSessionCheck _inner = null!;

    private IServiceScopeFactory _scopes = null!;

    private Guid? _armed;

    private int _pollsBeforeSessionEnd;

    private TaskCompletionSource? _pollsSeen;

    public bool Ended { get; private set; }

    // Waits for this many hub long-polling GETs (the id query on /hubs/live) before ending the armed session, so the test
    // proves a poll after the end closes cleanly rather than depending on scheduler luck.
    public void AwaitHubPollsBeforeSessionEnd(int count)
    {
        _pollsBeforeSessionEnd = count;
        _pollsSeen = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    public void HubPollObserved()
    {
        if (_pollsBeforeSessionEnd <= 0)
        {
            return;
        }
        if (Interlocked.Decrement(ref _pollsBeforeSessionEnd) == 0)
        {
            _pollsSeen?.TrySetResult();
        }
    }

    public IHubSessionCheck Around(IHubSessionCheck inner, IServiceProvider services)
    {
        _inner = inner;
        _scopes = services.GetRequiredService<IServiceScopeFactory>();
        return this;
    }

    public void Arm(Guid sessionId) => _armed = sessionId;

    public async Task<bool> AllowsAsync(ClaimsPrincipal caller)
    {
        if (_armed is { } sessionId && DeviceSessionClaim.Of(caller) == sessionId)
        {
            _armed = null;
            if (_pollsSeen is { } pollsSeen)
            {
                await pollsSeen.Task;
            }
            await using var scope = _scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var now = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
            Ended = await db.DeviceSessions
                .Where(s => s.Id == sessionId && s.EndedAt == null)
                .ExecuteUpdateAsync(set => set
                    .SetProperty(s => s.EndedAt, now)
                    .SetProperty(s => s.EndReason, (DeviceSessionEndReason?)DeviceSessionEndReason.WebSignOut)) == 1;
        }
        return await _inner.AllowsAsync(caller);
    }
}
