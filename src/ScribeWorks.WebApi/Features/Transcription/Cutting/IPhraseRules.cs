using ScribeWorks.WebApi.Features.Transcription.Engine;

namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// The per-phrase rules of the phone's cutter: the gain a quiet phrase gets, its level, and the retry of a thin or empty result.
public interface IPhraseRules
{
    float Gain(float[] samples);

    double? LevelDb(float[] samples);

    Task<PhraseText> DecodeWithRetryAsync(Func<float[], Task<PhraseText>> decode, float[] raw, float gain, string modelId);
}
