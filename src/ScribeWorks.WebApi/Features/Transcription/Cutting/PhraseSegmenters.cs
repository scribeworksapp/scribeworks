using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// Pass-through stand-in: fixed 10 second phrases, nothing joined.
// TODO: the C# port of the phone's energy phrase segmenter replaces this.
[RegisterSingleton(For = typeof(IPhraseSegmenters))]
public sealed class PhraseSegmenters : IPhraseSegmenters
{
    public const int SAMPLE_RATE = 16_000;
    public const int PHRASE_MS = 10_000;

    public IPhraseSegmenter Create(int fromMs, Action<Phrase> onPhrase) => new FixedSegmenter(fromMs, onPhrase);

    private sealed class FixedSegmenter(int fromMs, Action<Phrase> onPhrase) : IPhraseSegmenter
    {
        private const int PHRASE_SAMPLES = PHRASE_MS * SAMPLE_RATE / 1000;

        private readonly List<float> _pending = [];
        private long _emittedSamples;

        public void Push(ReadOnlySpan<float> samples16k)
        {
            foreach (var sample in samples16k)
            {
                _pending.Add(sample);
                if (_pending.Count == PHRASE_SAMPLES)
                {
                    Emit();
                }
            }
        }

        public void Flush()
        {
            if (_pending.Count > 0)
            {
                Emit();
            }
        }

        private void Emit()
        {
            var samples = _pending.ToArray();
            _pending.Clear();
            var start = fromMs + (int)(_emittedSamples * 1000 / SAMPLE_RATE);
            _emittedSamples += samples.Length;
            onPhrase(new Phrase(start, fromMs + (int)(_emittedSamples * 1000 / SAMPLE_RATE), samples));
        }
    }
}
