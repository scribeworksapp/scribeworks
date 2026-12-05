using System.Security.Claims;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// The IHubSessionCheck seam, swapped in through ConfigureTestServices: once armed with a device session, the next check of a
// caller holding that session throws, as a store error would while DeviceConnections re-reads a connection in
// OnConnectedAsync. Every later check of that session (which only a sweep makes) is counted and passed to the real check.
public sealed class ThrowsOnCheck : IHubSessionCheck
{
    private IHubSessionCheck _inner = null!;

    private Guid? _armed;

    private Guid? _thrownFor;

    private int _checksAfterThrow;

    public bool Thrown => _thrownFor != null;

    public int ChecksAfterThrow => Volatile.Read(ref _checksAfterThrow);

    public IHubSessionCheck Around(IHubSessionCheck inner)
    {
        _inner = inner;
        return this;
    }

    public void Arm(Guid sessionId) => _armed = sessionId;

    public Task<bool> AllowsAsync(ClaimsPrincipal caller)
    {
        var sessionId = DeviceSessionClaim.Of(caller);
        if (sessionId != null && sessionId == _armed)
        {
            _armed = null;
            _thrownFor = sessionId;
            throw new InvalidOperationException("The store is unavailable.");
        }
        if (sessionId != null && sessionId == _thrownFor)
        {
            Interlocked.Increment(ref _checksAfterThrow);
        }
        return _inner.AllowsAsync(caller);
    }
}
