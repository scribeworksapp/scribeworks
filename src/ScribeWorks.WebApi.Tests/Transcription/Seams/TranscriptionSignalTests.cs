using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Tests.Transcription.Fakes;

namespace ScribeWorks.WebApi.Tests.Transcription.Seams;

[TestFixture]
public class TranscriptionSignalTests
{
    [Test]
    public async Task Wake_CalledTwiceBeforeAWait_ShouldGiveOneWake()
    {
        var signal = new TranscriptionSignal();
        signal.Wake();
        signal.Wake();

        (await signal.WaitAsync(CancellationToken.None)).ShouldBeTrue();

        var second = signal.WaitAsync(CancellationToken.None);
        second.IsCompleted.ShouldBeFalse();
        signal.Wake();
        (await Within.SecondsAsync(second.AsTask())).ShouldBeTrue();
    }

    [Test]
    public async Task WaitAsync_WithNoWake_ShouldStopWhenCancelled()
    {
        var signal = new TranscriptionSignal();
        using var cancel = new CancellationTokenSource();
        var waiting = signal.WaitAsync(cancel.Token).AsTask();

        await cancel.CancelAsync();

        await Should.ThrowAsync<OperationCanceledException>(waiting);
    }
}
