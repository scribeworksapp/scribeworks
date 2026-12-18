using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// Pass-through stand-in: every decoded line comes out as it is.
// TODO: the C# port of the phone's noise-line and line-joining rules replaces this.
[RegisterSingleton(For = typeof(IAfterDecodes))]
public sealed class AfterDecodes : IAfterDecodes
{
    public IAfterDecode Create(Action<SegmentLine> onLine) => new PassThrough(onLine);

    private sealed class PassThrough(Action<SegmentLine> onLine) : IAfterDecode
    {
        public void Push(DecodedLine line) => onLine(line.Line);

        public void Flush()
        {
        }
    }
}
