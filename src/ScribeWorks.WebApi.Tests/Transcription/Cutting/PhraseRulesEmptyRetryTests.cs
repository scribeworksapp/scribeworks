using ScribeWorks.WebApi.Features.Transcription.Cutting;
using ScribeWorks.WebApi.Features.Transcription.Engine;

namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

// What the retry goldens can't show: where the audio sits in the silence (they record only a call's length, first sample and sum) and
// which decode the language comes from (they use one language for both).
[TestFixture]
public class PhraseRulesEmptyRetryTests
{
    private const string MODEL_ID = "parakeet-tdt-0.6b-v3-int8";

    private readonly PhraseRules _rules = new();

    [Test]
    public async Task DecodeWithRetryAsync_WhenTheSecondTryIsKept_ShouldPadBothSidesAndTakeItsTextAndLanguage()
    {
        var raw = Phrase();
        var gain = _rules.Gain(raw);
        var calls = new List<float[]>();

        var result = await _rules.DecodeWithRetryAsync(Scripted(calls, new("a.", "en"), new("we agreed", "fr")), raw, gain, MODEL_ID);

        gain.ShouldBeGreaterThan(1f);
        var gained = raw.Select(s => (float)((double)s * gain)).ToArray();
        calls.Count.ShouldBe(2);
        // 16,001 samples are missing from 8 s after 2 s each side, so the odd one goes behind.
        calls[1].ShouldBe([.. new float[40_000], .. gained, .. new float[40_001]]);
        result.ShouldBe(new PhraseText("we agreed", "fr"));
    }

    [Test]
    public async Task DecodeWithRetryAsync_WhenTheSecondTryIsEmpty_ShouldKeepTheFirstTextAndLanguage()
    {
        var raw = Phrase();
        var calls = new List<float[]>();

        var result = await _rules.DecodeWithRetryAsync(Scripted(calls, new("a.", "en"), new("", "fr")), raw, _rules.Gain(raw), MODEL_ID);

        calls.Count.ShouldBe(2);
        result.ShouldBe(new PhraseText("a.", "en"));
    }

    [Test]
    public async Task DecodeWithRetryAsync_WhenTheFirstTextIsTwoNonLatinLetters_ShouldDecodeOnce()
    {
        var raw = Phrase();
        var calls = new List<float[]>();

        var result = await _rules.DecodeWithRetryAsync(Scripted(calls, new("да", "ru"), new("we agreed", "fr")), raw, _rules.Gain(raw), MODEL_ID);

        calls.Count.ShouldBe(1);
        result.ShouldBe(new PhraseText("да", "ru"));
    }

    // 47,999 samples: 2 s of quiet speech, so it is raised, then just under 1 s of room noise.
    private static float[] Phrase() =>
        [.. Enumerable.Range(0, 47_999).Select(i => (i < 32_000 ? 0.01f : 0.0001f) * (i % 2 == 0 ? 1f : -0.5f))];

    private static Func<float[], Task<PhraseText>> Scripted(List<float[]> calls, PhraseText first, PhraseText second) =>
        samples =>
        {
            calls.Add(samples);
            return Task.FromResult(calls.Count == 1 ? first : second);
        };
}
