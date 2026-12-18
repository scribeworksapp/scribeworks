using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Transcription.Engine;

namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// Pass-through stand-in: gain 1, no level, no retry.
// TODO: the port of the phone's phrase gain, level and thin-result retry replaces this.
[RegisterSingleton(For = typeof(IPhraseRules))]
public sealed class PhraseRules : IPhraseRules
{
    public float Gain(float[] samples) => 1f;

    public double? LevelDb(float[] samples) => null;

    public Task<PhraseText> DecodeWithRetryAsync(Func<float[], Task<PhraseText>> decode, float[] raw, float gain, string modelId) => decode(raw);
}
