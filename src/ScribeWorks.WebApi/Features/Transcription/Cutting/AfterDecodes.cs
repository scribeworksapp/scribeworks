using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// The phone's after-decode step, ported: noise lines are dropped, the rest are joined.
[RegisterSingleton(For = typeof(IAfterDecodes))]
public sealed class AfterDecodes : IAfterDecodes
{
    public IAfterDecode Create(Action<SegmentLine> onLine) => new JoiningAfterDecode(onLine);

    private sealed class JoiningAfterDecode(Action<SegmentLine> onLine) : IAfterDecode
    {
        private readonly LineJoiner _joiner = new(onLine);

        public void Push(DecodedLine line)
        {
            if (NoiseLines.IsNoise(line.Line.Text, line.LevelDb))
            {
                return;
            }
            _joiner.Push(line.Line);
        }

        public void Flush() => _joiner.Flush();
    }
}
