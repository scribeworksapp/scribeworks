using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Seams;

[TestFixture]
public class HeavyJobGateTests
{
    [Test]
    public async Task EnterAsync_WhileAnotherJobHoldsTheGate_ShouldWaitUntilItIsDisposed()
    {
        var gate = new HeavyJobGate();
        var first = await gate.EnterAsync(CancellationToken.None);

        var second = gate.EnterAsync(CancellationToken.None);
        second.IsCompleted.ShouldBeFalse();

        first.Dispose();
        using var hold = await Within.SecondsAsync(second);
        hold.ShouldNotBeNull();
    }

    [Test]
    public async Task Dispose_CalledTwice_ShouldReleaseOnlyOnce()
    {
        var gate = new HeavyJobGate();
        var first = await gate.EnterAsync(CancellationToken.None);
        first.Dispose();
        var second = await gate.EnterAsync(CancellationToken.None);

        first.Dispose();

        var third = gate.EnterAsync(CancellationToken.None);
        third.IsCompleted.ShouldBeFalse();
        second.Dispose();
        using var hold = await Within.SecondsAsync(third);
        hold.ShouldNotBeNull();
    }

    [Test]
    public async Task EnterAsync_CancelledWhileWaiting_ShouldNotHoldTheGate()
    {
        var gate = new HeavyJobGate();
        var first = await gate.EnterAsync(CancellationToken.None);
        using var cancel = new CancellationTokenSource();
        var cancelled = gate.EnterAsync(cancel.Token);

        await cancel.CancelAsync();
        await Should.ThrowAsync<OperationCanceledException>(cancelled);

        first.Dispose();
        using var next = await Within.SecondsAsync(gate.EnterAsync(CancellationToken.None));
        next.ShouldNotBeNull();
    }
}
