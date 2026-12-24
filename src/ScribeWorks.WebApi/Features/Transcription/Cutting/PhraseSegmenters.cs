using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// Makes the phone's energy phrase segmenter, ported (D5, D25).
[RegisterSingleton(For = typeof(IPhraseSegmenters))]
public sealed class PhraseSegmenters : IPhraseSegmenters
{
    public const int SAMPLE_RATE = EnergyPhraseSegmenter.TARGET_RATE;

    public IPhraseSegmenter Create(int fromMs, Action<Phrase> onPhrase) => new EnergyPhraseSegmenter(fromMs, onPhrase);
}
