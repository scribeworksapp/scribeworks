using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Tests.Live.Journeys;

// An ILiveEvents whose every send fails, as a hub or backplane that is broken would.
public sealed class ThrowingLiveEvents : ILiveEvents
{
    public Task ToPersonAsync(Guid userId, LiveEvent e, CancellationToken ct = default)
        => throw new InvalidOperationException("The live send failed on purpose.");

    public Task ToAdminsAsync(LiveEvent e, CancellationToken ct = default)
        => throw new InvalidOperationException("The live send failed on purpose.");
}
