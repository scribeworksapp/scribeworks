using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Transcription;

// One heavy native job at a time on an instance (D9): finding speakers and transcribing share this gate, because either one can
// use every core and a large share of the memory. Dispose what EnterAsync returns to let the next job in. A wait that is
// cancelled never holds the gate.
[RegisterSingleton]
public sealed class HeavyJobGate
{
    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task<IDisposable> EnterAsync(CancellationToken cancellationToken)
    {
        await _gate.WaitAsync(cancellationToken);
        return new Hold(_gate);
    }

    private sealed class Hold(SemaphoreSlim gate) : IDisposable
    {
        private int _released;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _released, 1) == 0)
            {
                gate.Release();
            }
        }
    }
}
