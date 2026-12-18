using ScribeWorks.WebApi.Features.Transcription.Cutting;
using ScribeWorks.WebApi.Features.Transcription.Engine;

namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

public sealed record LevelGolden(string Name, IReadOnlyList<PartGolden> Parts, bool Raised, double RaisedSum, double RaisedFirst, double? LevelDb)
{
    public override string ToString() => Name;
}

public sealed record NoiseGolden(string Text, double? LevelDb, bool Noise);

public sealed record CallGolden(int Length, double First, double Sum);

public sealed record RetryGolden(
    string Name,
    IReadOnlyList<PartGolden> Parts,
    string ModelId,
    int LongWords,
    int PartWords,
    string? PartText,
    string Language,
    bool GainRaised,
    IReadOnlyList<CallGolden> Calls,
    string Text)
{
    public override string ToString() => Name;
}

public sealed record RulesGoldens(IReadOnlyList<LevelGolden> Levels, IReadOnlyList<NoiseGolden> Noise, IReadOnlyList<RetryGolden> Retries);

// Gain, level, noise lines and the thin-result retry, each against what the phone's TypeScript gave for the same input.
[TestFixture]
public class PhraseRulesGoldenTests
{
    // The level is a log10; the TypeScript's and .NET's math libraries may differ in the last bits, so levels are compared to 1e-4.
    private const double LEVEL_TOLERANCE = 1e-4;

    private static readonly RulesGoldens _goldens = GoldenFiles.Read<RulesGoldens>("rules.json");
    private readonly PhraseRules _rules = new();

    public static IEnumerable<TestCaseData> LevelCases() => _goldens.Levels.Select(g => new TestCaseData(g).SetName($"Level_{g.Name}"));

    public static IEnumerable<TestCaseData> NoiseCases() =>
        _goldens.Noise.Select(g => new TestCaseData(g).SetName($"Noise_{g.Text.Trim()}_at_{g.LevelDb?.ToString() ?? "unknown"}"));

    public static IEnumerable<TestCaseData> RetryCases() => _goldens.Retries.Select(g => new TestCaseData(g).SetName($"Retry_{g.Name}"));

    [TestCaseSource(nameof(LevelCases))]
    public void Gain_ShouldRaiseTheSamplesAsThePhoneDoes(LevelGolden golden)
    {
        var raw = GoldenAudio.Build(golden.Parts).ToArray();
        var gain = _rules.Gain(raw);
        (gain > 1f).ShouldBe(golden.Raised);
        var raised = golden.Raised ? raw.Select(s => (float)((double)s * gain)).ToArray() : raw;
        GoldenAudio.Sum(raised).ShouldBe(golden.RaisedSum);
        (raised.Length > 0 ? raised[0] : 0f).ShouldBe((float)golden.RaisedFirst);
    }

    [TestCaseSource(nameof(LevelCases))]
    public void LevelDb_ShouldBeThePhonesLevel(LevelGolden golden)
    {
        var level = _rules.LevelDb(GoldenAudio.Build(golden.Parts).ToArray());
        if (golden.LevelDb is null)
        {
            level.ShouldBeNull();
            return;
        }
        level.ShouldNotBeNull();
        level.Value.ShouldBe(golden.LevelDb.Value, LEVEL_TOLERANCE);
    }

    [TestCaseSource(nameof(NoiseCases))]
    public void IsNoise_ShouldBeThePhonesVerdict(NoiseGolden golden)
    {
        // A lone line comes out of the after-decode step unless it is noise.
        var lines = new List<SegmentLine>();
        var after = new AfterDecodes().Create(lines.Add);
        after.Push(new DecodedLine(new SegmentLine(0, 1000, golden.Text, null), golden.LevelDb));
        after.Flush();
        lines.Count.ShouldBe(golden.Noise ? 0 : 1);
    }

    [TestCaseSource(nameof(RetryCases))]
    public async Task DecodeWithRetryAsync_ShouldDecodeAndKeepAsThePhoneDoes(RetryGolden golden)
    {
        var raw = GoldenAudio.Build(golden.Parts).ToArray();
        var gain = _rules.Gain(raw);
        (gain > 1f).ShouldBe(golden.GainRaised);
        var calls = new List<CallGolden>();
        Task<PhraseText> Decode(float[] samples)
        {
            var n = calls.Count;
            calls.Add(new CallGolden(samples.Length, samples.Length > 0 ? samples[0] : 0, GoldenAudio.Sum(samples)));
            var text = n == 0 ? Words(golden.LongWords) : golden.PartText ?? Words(golden.PartWords);
            return Task.FromResult(new PhraseText(text, golden.Language));
        }

        var result = await _rules.DecodeWithRetryAsync(Decode, raw, gain, golden.ModelId);

        calls.ShouldBe(golden.Calls);
        result.Text.ShouldBe(golden.Text);
        result.Language.ShouldBe(golden.Language);
    }

    private static string Words(int n) => string.Join(' ', Enumerable.Repeat("w", n));
}
