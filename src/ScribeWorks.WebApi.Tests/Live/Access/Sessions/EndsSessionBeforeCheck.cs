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
public sealed class EndsSessionBeforeCheck
{
    private IHubSessionCheck _inner = null!;

    private IServiceScopeFactory _scopes = null!;

    private LongPollingSessionEndSynchronizer? _longPollingRace;

    private Guid? _armed;

    public bool Ended { get; private set; }

    public IHubSessionCheck Around(IHubSessionCheck inner, IServiceProvider services, LongPollingSessionEndSynchronizer? longPollingRace = null)
    {
        _inner = inner;
        _scopes = services.GetRequiredService<IServiceScopeFactory>();
        _longPollingRace = longPollingRace;
        return new Check(this);
    }

    public void Arm(Guid sessionId) => _armed = sessionId;

    public void ArmLongPollingRace(LongPollingSessionEndSynchronizer sync)
    {
        _longPollingRace = sync;
        sync.Arm();
    }

    private sealed class Check(EndsSessionBeforeCheck host) : IHubSessionCheck
    {
        public async Task<bool> AllowsAsync(ClaimsPrincipal caller)
        {
            if (host._armed is { } sessionId && DeviceSessionClaim.Of(caller) == sessionId)
            {
                host._armed = null;
                if (host._longPollingRace is { IsArmed: true })
                {
                    await host._longPollingRace.WaitForPostHandshakePollAsync();
                }
                await using var scope = host._scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var now = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
                host.Ended = await db.DeviceSessions
                    .Where(s => s.Id == sessionId && s.EndedAt == null)
                    .ExecuteUpdateAsync(set => set
                        .SetProperty(s => s.EndedAt, now)
                        .SetProperty(s => s.EndReason, (DeviceSessionEndReason?)DeviceSessionEndReason.WebSignOut)) == 1;
            }
            return await host._inner.AllowsAsync(caller);
        }
    }
}