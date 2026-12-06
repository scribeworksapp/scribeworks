using System.Security.Claims;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// The IHubSessionCheck seam, swapped in through ConfigureTestServices: once armed with a device session, the next check of a
// caller holding that session throws, as a store error would while DeviceConnections re-reads a connection in
// OnConnectedAsync. Every later check of that session (which only a sweep makes) is counted and passed to the real check.
public sealed class ThrowsOnCheck
{
    private IHubSessionCheck _inner = null!;

    private LongPollingSessionEndSynchronizer? _longPollingRace;

    private Guid? _armed;

    private Guid? _thrownFor;

    private int _checksAfterThrow;

    public bool Thrown => _thrownFor != null;

    public int ChecksAfterThrow => Volatile.Read(ref _checksAfterThrow);

    public IHubSessionCheck Around(IHubSessionCheck inner, LongPollingSessionEndSynchronizer? longPollingRace = null)
    {
        _inner = inner;
        _longPollingRace = longPollingRace;
        return new Check(this);
    }

    public void Arm(Guid sessionId) => _armed = sessionId;

    public void ArmLongPollingRace(LongPollingSessionEndSynchronizer sync)
    {
        _longPollingRace = sync;
        sync.Arm();
    }

    private sealed class Check(ThrowsOnCheck host) : IHubSessionCheck
    {
        public Task<bool> AllowsAsync(ClaimsPrincipal caller) => AllowsCoreAsync(caller);

        private async Task<bool> AllowsCoreAsync(ClaimsPrincipal caller)
        {
            var sessionId = DeviceSessionClaim.Of(caller);
            if (sessionId != null && sessionId == host._armed)
            {
                host._armed = null;
                if (host._longPollingRace is { IsArmed: true })
                {
                    await host._longPollingRace.WaitForPostHandshakePollAsync();
                }
                host._thrownFor = sessionId;
                throw new InvalidOperationException("The store is unavailable.");
            }
            if (sessionId != null && sessionId == host._thrownFor)
            {
                Interlocked.Increment(ref host._checksAfterThrow);
            }
            return await host._inner.AllowsAsync(caller);
        }
    }
}